// src/components/MorningPicture.jsx
// The four "morning picture" cards (the overdue figures are in Overdue.jsx). Every number comes from src/lib/calc.js.
// Sales and Collected count the voucher types named in books.voucherTypes
// (from settings); Cash is Tally's Cash-in-Hand group total.
import { morningPicture } from '../lib/calc.js';
import { formatDate, formatINR, formatPlain } from '../lib/format.js';

function Card({ title, children }) {
  return (
    <section className="card">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

// Small line shown when test entries are inside a total (we keep them so
// totals match Tally, but we say so).
function TestNote({ count, total }) {
  if (!count) return null;
  return (
    <p className="small test">
      Includes {count} test {count === 1 ? 'entry' : 'entries'} ({formatINR(total)}), kept so totals match Tally.
    </p>
  );
}

export default function MorningPicture({ books }) {
  // day = "yesterday" = last voucher date in the books
  const { day, voucherTypes, sales, collected, cash, cashAccounts, banks, bankTotal } = morningPicture(books);
  const typeText = (list) => list.join(' + ');

  return (
    <>
      <h2>
        Morning picture for {formatDate(day)}
      </h2>
      <p className="small">
        "Yesterday" here means the last date that has vouchers in the books: <strong>{formatDate(day)}</strong>.
      </p>

      <div className="cards">
        <Card title="Yesterday's sales">
          <p className="big">{formatINR(sales.total)}</p>
          <p className="small">{sales.count} {typeText(voucherTypes.sales)} vouchers · incl. GST</p>
          <TestNote count={sales.testCount} total={sales.testTotal} />
        </Card>

        <Card title="Collected">
          <p className="big">{formatINR(collected.total)}</p>
          <p className="small">{collected.count} {typeText(voucherTypes.receipts)} vouchers on {formatDate(day)}</p>
          <TestNote count={collected.testCount} total={collected.testTotal} />
        </Card>

        <Card title="Cash">
          <p className="big">{formatINR(cash)}</p>
          <p className="small">Closing balance of the Cash-in-Hand group, as exported</p>
          {cashAccounts.length > 0 && (
            <table className="mini" aria-label="Cash ledgers">
              <tbody>
                {cashAccounts.map((a) => (
                  <tr key={a.name}>
                    <td>{a.name}</td>
                    <td className="num">{formatINR(a.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card title="Bank">
          <table className="mini">
            <tbody>
              {banks.map((b) => (
                <tr key={b.name}>
                  <td>{b.name}{b.note && <sup>*</sup>}</td>
                  <td className="num">{b.note ? formatPlain(b.amount) : formatINR(b.amount)}</td>
                </tr>
              ))}
              <tr className="total">
                <td>Total (as Tally adds it)</td>
                <td className="num">{formatINR(bankTotal)}</td>
              </tr>
            </tbody>
          </table>
          {banks.filter((b) => b.note).map((b) => (
            <p key={b.name} className="small">* {b.name}: {b.note}</p>
          ))}
        </Card>

      </div>
    </>
  );
}
