import {
  Contract,
  rpc as SorobanRpc,
  TransactionBuilder,
  BASE_FEE,
  nativeToScVal,
  Address,
  xdr,
  scValToNative,
} from "@stellar/stellar-sdk";
import { CONTRACT_ID, NETWORK_PASSPHRASE, RPC_URL } from "./contractConfig";

const server = new SorobanRpc.Server(RPC_URL);

export async function getAccount(address: string) {
  return server.getAccount(address);
}

export async function createGroupTx(senderAddr: string): Promise<string> {
  const account = await server.getAccount(senderAddr);
  const contract = new Contract(CONTRACT_ID);

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      contract.call(
        "create_group",
        new Address(senderAddr).toScVal(),
      )
    )
    .setTimeout(0)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (SorobanRpc.Api.isSimulationError(sim)) {
    throw new Error(`Simulation failed: ${sim.error}`);
  }
  return SorobanRpc.assembleTransaction(tx, sim).build().toXDR();
}

export async function joinGroupTx(senderAddr: string, groupId: number): Promise<string> {
  const account = await server.getAccount(senderAddr);
  const contract = new Contract(CONTRACT_ID);

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      contract.call(
        "join_group",
        nativeToScVal(groupId, { type: "u32" }),
        new Address(senderAddr).toScVal(),
      )
    )
    .setTimeout(0)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (SorobanRpc.Api.isSimulationError(sim)) {
    throw new Error(`Simulation failed: ${sim.error}`);
  }
  return SorobanRpc.assembleTransaction(tx, sim).build().toXDR();
}

export async function addExpenseTx(
  senderAddr: string,
  groupId: number,
  amount: bigint,
  participants: string[]
): Promise<string> {
  const account = await server.getAccount(senderAddr);
  const contract = new Contract(CONTRACT_ID);

  const participantsScVal = xdr.ScVal.scvVec(
    participants.map((p) => new Address(p).toScVal())
  );

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      contract.call(
        "add_expense",
        nativeToScVal(groupId, { type: "u32" }),
        new Address(senderAddr).toScVal(),
        nativeToScVal(amount, { type: "i128" }),
        participantsScVal,
      )
    )
    .setTimeout(0)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (SorobanRpc.Api.isSimulationError(sim)) {
    throw new Error(`Simulation failed: ${sim.error}`);
  }
  return SorobanRpc.assembleTransaction(tx, sim).build().toXDR();
}

export async function settlePaymentTx(
  senderAddr: string,
  groupId: number,
  toAddr: string,
  amount: bigint,
  tokenId: string
): Promise<string> {
  const account = await server.getAccount(senderAddr);
  const contract = new Contract(CONTRACT_ID);

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      contract.call(
        "settle_payment",
        nativeToScVal(groupId, { type: "u32" }),
        new Address(senderAddr).toScVal(),
        new Address(toAddr).toScVal(),
        nativeToScVal(amount, { type: "i128" }),
        new Address(tokenId).toScVal(),
      )
    )
    .setTimeout(0)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (SorobanRpc.Api.isSimulationError(sim)) {
    throw new Error(`Simulation failed: ${sim.error}`);
  }
  return SorobanRpc.assembleTransaction(tx, sim).build().toXDR();
}

export async function getBalances(
  groupId: number
): Promise<Record<string, bigint>> {
  const account = await server.getAccount(
    "GAIH3ULLFQ4RDMYCHME4L5S66A7OXDLR3YF5K67OEPB5P26S57CCW7ZJ"
  );
  const contract = new Contract(CONTRACT_ID);

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      contract.call(
        "get_balances",
        nativeToScVal(groupId, { type: "u32" }),
      )
    )
    .setTimeout(0)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (SorobanRpc.Api.isSimulationError(sim)) {
    throw new Error(`Simulation failed: ${sim.error}`);
  }

  const result = sim as SorobanRpc.Api.SimulateTransactionSuccessResponse;
  if (!result.result) return {};
  const native = scValToNative(result.result.retval);
  // native is a Map-like object
  const out: Record<string, bigint> = {};
  if (native instanceof Map) {
    for (const [k, v] of native.entries()) {
      out[k] = BigInt(v);
    }
  } else if (native && typeof native === "object") {
    for (const [k, v] of Object.entries(native)) {
      out[k] = BigInt(v as any);
    }
  }
  return out;
}

export async function getMembers(groupId: number): Promise<string[]> {
  const account = await server.getAccount(
    "GAIH3ULLFQ4RDMYCHME4L5S66A7OXDLR3YF5K67OEPB5P26S57CCW7ZJ"
  );
  const contract = new Contract(CONTRACT_ID);

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      contract.call(
        "get_members",
        nativeToScVal(groupId, { type: "u32" }),
      )
    )
    .setTimeout(0)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (SorobanRpc.Api.isSimulationError(sim)) {
    throw new Error(`Simulation failed: ${sim.error}`);
  }

  const result = sim as SorobanRpc.Api.SimulateTransactionSuccessResponse;
  if (!result.result) return [];
  const native = scValToNative(result.result.retval);
  return Array.isArray(native) ? (native as string[]) : [];
}

export async function waitForTransaction(txHash: string): Promise<string> {
  let status = "PENDING";
  let attempts = 0;
  while (status === "PENDING" || status === "NOT_FOUND") {
    if (attempts++ > 20) throw new Error("Transaction timeout");
    await new Promise((r) => setTimeout(r, 2000));
    const result = await server.getTransaction(txHash);
    if (result.status === "SUCCESS") return "SUCCESS";
    if (result.status === "FAILED") throw new Error("Transaction failed");
    status = result.status;
  }
  return status;
}

export { server };
