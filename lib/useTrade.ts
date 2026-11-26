'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { VersionedTransaction } from '@solana/web3.js';
import { erc20Abi, type Hex } from 'viem';
import { readContract, sendTransaction, switchChain, waitForTransactionReceipt, writeContract } from 'wagmi/actions';
import { useAppKitAccount, useAppKitProvider } from '@reown/appkit/react';
import type { Provider as SolanaProvider } from '@reown/appkit-adapter-solana/react';
import type { Plan, Route } from '@/lib/trade/router';
import { api } from './api';
import { wagmiAdapter } from './appkit';

export type TradeRequest = { side: 'buy'; symbol: string; usd: number } | { side: 'sell'; tokenId: number; walletId: number; shares: number | 'all' };

export type TradeStep = 'idle' | 'planning' | 'review' | 'switching' | 'approving' | 'signing' | 'confirming' | 'done' | 'failed';

/** Quotes older than this are refreshed before signing. */
const QUOTE_TTL_MS = 40_000;

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Plan → review → execute. Execution signs with the connected wallet that
 * owns the route's funds: approve (if needed) + send on EVM, or sign-and-send
 * the prepared transaction on Solana. Then tracks the trade until it settles.
 */
export function useTrade() {
  const qc = useQueryClient();
  const evm = useAppKitAccount({ namespace: 'eip155' });
  const sol = useAppKitAccount({ namespace: 'solana' });
  const { walletProvider: solProvider } = useAppKitProvider<SolanaProvider>('solana');

  const [step, setStep] = useState<TradeStep>('idle');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [plannedAt, setPlannedAt] = useState(0);
  const [request, setRequest] = useState<TradeRequest | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  async function makePlan(req: TradeRequest) {
    setStep('planning');
    setError(null);
    setRequest(req);
    try {
      const p = await api<Plan>('/api/trade/plan', { body: req });
      setPlan(p);
      setPlannedAt(Date.now());
      setSelected(p.best ?? (p.routes.length ? 0 : null));
      setStep('review');
      return p;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep('idle');
      return null;
    }
  }

  async function execute() {
    if (!plan || selected == null || !request) return;
    let route: Route | undefined = plan.routes[selected];
    if (!route?.feasible || !route.tx) return;

    // Stale quote: refresh, keep the same route if it still exists, and ask again.
    if (Date.now() - plannedAt > QUOTE_TTL_MS) {
      const fresh = await makePlan(request);
      if (!fresh) return;
      const i = fresh.routes.findIndex((r) => r.tokenId === route!.tokenId && r.from.chain === route!.from.chain && r.feasible);
      if (i >= 0) setSelected(i);
      setError('Prices were refreshed. Check the new quote and confirm again.');
      return;
    }

    setError(null);
    try {
      let hash: string;
      const tx = route.tx!;
      if (tx.kind === 'evm') {
        if (!evm.address || evm.address.toLowerCase() !== route.from.owner.toLowerCase()) {
          throw new Error(`Switch your wallet to ${route.from.owner.slice(0, 6)}…${route.from.owner.slice(-4)}, which holds the funds for this trade.`);
        }
        const config = wagmiAdapter.wagmiConfig;
        const account = route.from.owner as Hex;
        setStep('switching');
        await switchChain(config, { chainId: tx.chainId });
        if (tx.approval) {
          const allowance = await readContract(config, {
            chainId: tx.chainId,
            address: tx.approval.token as Hex,
            abi: erc20Abi,
            functionName: 'allowance',
            args: [account, tx.approval.spender as Hex],
          });
          if (allowance < BigInt(tx.approval.amount)) {
            setStep('approving');
            const approveHash = await writeContract(config, {
              chainId: tx.chainId,
              account,
              address: tx.approval.token as Hex,
              abi: erc20Abi,
              functionName: 'approve',
              args: [tx.approval.spender as Hex, BigInt(tx.approval.amount)],
            });
            await waitForTransactionReceipt(config, { chainId: tx.chainId, hash: approveHash });
          }
        }
        setStep('signing');
        hash = await sendTransaction(config, {
          chainId: tx.chainId,
          account,
          to: tx.to as Hex,
          data: tx.data as Hex,
          value: BigInt(tx.value),
          gas: tx.gasLimit ? BigInt(tx.gasLimit) : undefined,
        });
      } else {
        if (!sol.address || sol.address !== route.from.owner) {
          throw new Error(`Switch your Solana wallet to ${route.from.owner.slice(0, 4)}…${route.from.owner.slice(-4)}, which holds the funds for this trade.`);
        }
        if (!solProvider) throw new Error('Solana wallet not ready');
        setStep('signing');
        hash = await solProvider.signAndSendTransaction(VersionedTransaction.deserialize(base64ToBytes(tx.data)));
      }
      setTxHash(hash);
      setStep('confirming');

      const { id } = await api<{ id: string }>('/api/trade/submit', { body: { route, txHash: hash } });
      for (let i = 0; i < 200; i++) {
        await sleep(3000);
        const { trade } = await api<{ trade: { status: string } }>(`/api/trade/${id}`);
        if (trade.status === 'done') break;
        if (trade.status === 'failed') throw new Error('The trade didn’t complete. If funds left your wallet, they are refunded by the route provider.');
      }
      setStep('done');
      // Pull fresh balances right away.
      qc.setQueryData(['portfolio'], await api('/api/portfolio?refresh=1'));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/reject|denied|cancel/i.test(msg) ? 'You cancelled the request in your wallet.' : msg.split('\n')[0]!);
      setStep('failed');
    }
  }

  function reset() {
    setStep('idle');
    setPlan(null);
    setSelected(null);
    setError(null);
    setTxHash(null);
  }

  return { step, plan, selected, setSelected, error, txHash, makePlan, execute, reset, backToReview: () => setStep('review') };
}
