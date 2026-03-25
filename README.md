# SplitPay Live 💸

**SplitPay Live** is a decentralized, real-time expense-sharing application built on the Stellar blockchain using Soroban smart contracts. It allows groups of friends or colleagues to track shared costs and settle debts instantly and transparently.

## 🚀 Smart Contract Deployment

The SplitPay smart contract is deployed on the **Stellar Testnet**.

- **Contract ID:** `CDM3HMVQOQDENTVOGAE3MKN45REGO7QSZ7JPJBOXJJGMASZOC7E7EEXP`
- **Explorer Link:** [View on Stellar.expert](https://stellar.expert/explorer/testnet/contract/CDM3HMVQOQDENTVOGAE3MKN45REGO7QSZ7JPJBOXJJGMASZOC7E7EEXP)

## 🔄 Application Workflow

The SplitPay system follows a simple, transparent, and secure workflow on-chain:

### Workflow Diagram

```mermaid
graph TD
    A[Start] --> B[Connect Wallet]
    B --> C[Create or Join Group]
    C --> D[Add Expense]
    D --> E[Contract Calculates Balances]
    E --> F[Transparent Ledger Update]
    F --> G{Debt Exists?}
    G -- Yes --> H[Settle Payment via XLM]
    G -- No --> I[End]
    H --> F
```

### 1. Group Creation
Any user can initialize a new expense-sharing group by calling the `create_group` function. This requires the user's authorization (`require_auth`), assigns a unique `group_id` from instance storage, and registers the creator as the first member with a 0 balance in persistent storage.

### 2. Joining a Group
Other users can join an existing group using its `group_id`. The contract verifies the group exists and, if the member is not already present, adds them to the member list and initializes their balance.

### 3. Adding Expenses
Members can record an expense using `add_expense`:
- **Payer:** The person who paid upfront.
- **Amount:** Total cost incurred (i128).
- **Participants:** A list of members who should split the cost.
The contract calculates the `split_amount` and handles any modulo remainder by distributing it among participants. The payer's balance increases while participants' balances decrease accordingly.

### 4. Tracking Balances
The application provides real-time updates on shared balances via the `get_balances` function, which retrieves the `Map<Address, i128>` from the contract's persistent storage.

### 5. Settlement
Users can settle their debts via `settle_payment`. This function:
1. Performs a `token.transfer` (e.g., XLM) from the debtor to the creditor.
2. Updates the internal contract balances to reflect the repayment.
3. Emits a `Settled` event for frontend tracking.

## 🛠️ Technology Stack

- **Blockchain:** Stellar (Soroban Smart Contracts)
- **Smart Contract Language:** Rust
- **Frontend:** React + Vite + TypeScript
- **Styling:** Tailwind CSS + Shadcn/UI
- **Wallet Integration:** Stellar Wallets Kit (Freighter, Albedo, Hana, etc.)

## 📦 Getting Started

### Prerequisites
- [Stellar CLI](https://developers.stellar.org/docs/build/smart-contracts/getting-started/setup#install-the-soroban-cli)
- [Node.js](https://nodejs.org/)
- [Freighter Wallet](https://www.freighter.app/)

### Installation

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   cd splitpay
   ```

2. **Frontend Setup:**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

3. **Smart Contract (Optional):**
   If you wish to re-deploy or modify the contract:
   ```bash
   cd contract
   soroban contract build
   ```

## 📜 License
This project is licensed under the MIT License.
