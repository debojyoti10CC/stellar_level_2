import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  StellarWalletsKit,
  Networks,
  KitEventType,
} from '@creit.tech/stellar-wallets-kit';
import { FreighterModule } from "@creit.tech/stellar-wallets-kit/modules/freighter";
import { AlbedoModule } from "@creit.tech/stellar-wallets-kit/modules/albedo";
import { xBullModule } from "@creit.tech/stellar-wallets-kit/modules/xbull";
import { LobstrModule } from "@creit.tech/stellar-wallets-kit/modules/lobstr";

interface WalletContextType {
  address: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  signTransaction: (xdr: string, networkPassphrase: string) => Promise<{ signedTxXdr: string }>;
}

const WalletContext = createContext<WalletContextType>({
  address: null,
  connect: async () => {},
  disconnect: () => {},
  signTransaction: async () => ({ signedTxXdr: '' }),
});

export const useWallet = () => useContext(WalletContext);

export const WalletProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [address, setAddress] = useState<string | null>(null);

  useEffect(() => {
    // Initialize the kit with explicit modules
    StellarWalletsKit.init({
      network: Networks.TESTNET,
      modules: [
        new FreighterModule(),
        new AlbedoModule(),
        new xBullModule(),
        new LobstrModule(),
      ],
    });

    // Listen for state updates to get the address
    const unsub = StellarWalletsKit.on(KitEventType.STATE_UPDATED, (event) => {
      if (event.payload?.address) {
        setAddress(event.payload.address);
      }
    });

    return () => { unsub(); };
  }, []);

  const connect = async () => {
    try {
      const { address: addr } = await StellarWalletsKit.authModal();
      setAddress(addr);
    } catch (e: unknown) {
      const msg = String((e as Error)?.message ?? e).toLowerCase();
      if (!msg.includes('cancel') && !msg.includes('closed') && !msg.includes('user rejected')) {
        console.error('Wallet connect error:', e);
      }
    }
  };

  const disconnect = async () => {
    try {
      await StellarWalletsKit.disconnect();
    } catch { /* ignore */ }
    setAddress(null);
  };

  const signTransaction = async (xdr: string, networkPassphrase: string) => {
    return StellarWalletsKit.signTransaction(xdr, { networkPassphrase });
  };

  return (
    <WalletContext.Provider value={{ address, connect, disconnect, signTransaction }}>
      {children}
    </WalletContext.Provider>
  );
};
