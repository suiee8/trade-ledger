# Import file format

[Download the CSV template](../web/public/templates/trade-ledger-template.csv). Each row describes one completed trade. Fill in the symbol, side, quantity, entry and exit times, and both prices. Keep the header row and replace the example trades with yours. Other supported exports can still be imported.

For another CSV layout, upload the file, choose what each row represents, and
map its columns to Trade Ledger fields. Use **CSV layout options** before choosing
a file if you need to set the separator or header record manually. Recognized broker
exports are checked when you upload them. Open **Import settings** to adjust the
detected row type, mapping, or defaults before saving. A header
record of 0 treats every record as data. **Check import** shows the proposed
trades, unmatched positions, and rejected rows before you save anything.

An ISO 8601 time with an offset keeps its offset. The import setting supplies the timezone for dates without one.

| Column | Meaning | Accepted values | Example |
| --- | --- | --- | --- |
| `trade_id` | Your trade identifier | Unique text | `example-001` |
| `account` | Account name | Text | `Paper` |
| `symbol` | Instrument | Broker symbol | `AAPL` |
| `asset_class` | Asset type | Text | `stock` |
| `side` | Trade direction | long, short, buy, sell | `long` |
| `entry_time` | When the trade opened | ISO 8601 timestamp with offset | `2026-01-06T14:35:00Z` |
| `exit_time` | When the trade closed | ISO 8601 timestamp with offset | `2026-01-06T15:10:00Z` |
| `qty` | Quantity traded | Positive number | `10` |
| `entry_price` | Entry price per unit | Number | `188.20` |
| `exit_price` | Exit price per unit | Number | `189.05` |

## Perpetual futures fills

Trade Ledger recognizes the export with `created_at`, `underlying`,
`instrument_type`, `trade_type`, and the fill price, side, quantity, and status
columns. It pairs confirmed perpetual futures fills oldest first within each
instrument, including confirmed liquidation fills. The liquidation trigger price
does not enter P&L calculations. Fractional seconds and UTC offsets are retained.

Use this format for accounts that hold one net position per instrument. The export
does not include an exchange-reported P&L, fees, settlement currency, or a
contract multiplier. Check the import assumptions and compare the calculated P&L
with your exchange statement.
