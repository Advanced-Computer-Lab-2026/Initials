import { useEffect, useState } from "react";
import { getMyWallet } from "../api/wallet";
import "./Wallet.css";

const TYPE_LABELS = {
  credit: "Refund credit",
  debit: "Payment debit",
};

function formatMoney(value) {
  return Number(value).toFixed(2);
}

function formatDate(value) {
  return new Date(value).toLocaleString();
}

function Wallet() {
  const [wallet, setWallet] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    getMyWallet()
      .then((data) => {
        if (!cancelled) setWallet(data.wallet);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <main className="wallet-page">
        <p className="wallet-status">Loading your wallet...</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="wallet-page">
        <p className="wallet-status wallet-error" role="alert">
          {error}
        </p>
      </main>
    );
  }

  const transactions = wallet.transactions || [];

  return (
    <main className="wallet-page">
      <h1>My Wallet</h1>

      <section className="wallet-balance-card" aria-label="Current balance">
        <span className="wallet-balance-label">Current balance</span>
        <span className="wallet-balance-value">{formatMoney(wallet.balance)}</span>
      </section>

      <h2>Transaction history</h2>

      {transactions.length === 0 ? (
        <p className="wallet-status">No transactions yet</p>
      ) : (
        <div className="wallet-table-wrap">
          <table className="wallet-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Related request or payment</th>
                <th className="wallet-num">Amount</th>
                <th className="wallet-num">Balance after</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((t, index) => {
                const isCredit = t.type === "credit";
                return (
                  <tr key={t._id || index}>
                    <td data-label="Date">{formatDate(t.createdAt)}</td>
                    <td data-label="Type">{TYPE_LABELS[t.type] || t.type}</td>
                    <td data-label="Related request or payment">
                      {t.relatedRef || "-"}
                    </td>
                    <td
                      data-label="Amount"
                      className={`wallet-num ${
                        isCredit ? "wallet-credit" : "wallet-debit"
                      }`}
                    >
                      {isCredit ? "+" : "-"}
                      {formatMoney(t.amount)}
                    </td>
                    <td data-label="Balance after" className="wallet-num">
                      {formatMoney(t.balanceAfter)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

export default Wallet;
