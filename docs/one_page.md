# Quotix

Five factors vote on every Nifty 50 stock, every evening. A trade needs a good score and three of the five in favour.

Code: https://github.com/harshdubey1234/quotix · Demo: https://harshdubey1234.github.io/quotix/demo/

| 2020–24, the years it was built on | 2025–26, data it had never seen | Why it failed |
| --- | --- | --- |
| +18.2% a year | −3.2% a year | 18% → 1% |
| Nifty 50: +14.1% a year | Nifty 50: +3.9% a year | of trades gained over 20% |

## How it decides

After each close, five factors give every stock a vote from −1 to +1. The votes count equally, because weights fitted to the past are the easiest way to fool yourself. We buy at the next open when the average reaches +0.25 and at least three of the five agree, and we sell at −0.20. The gap between the two lines keeps the system from trading on noise.

- **Leadership.** Is it beating the other 49? Big investors buy slowly, so strength tends to last.
- **Dip.** Is it cheaper than last week? This stops us buying a stock on its best day.
- **Breadth.** Is the whole market healthy? We count the stocks in long uptrends. A wide advance is safer to join than a narrow one.
- **Calm.** Is fear fading? We compare India VIX with its 50-day average and would rather buy as fear fades than as it builds.
- **Take-home, our own factor.** Are buyers keeping their shares? NSE publishes how many traded shares buyers actually kept instead of selling the same day. A shop that sells more goods with fewer returns has real customers. We compare a stock's last 10 days with its own 60-day habit. It was the only factor that clearly helped in both periods.

## Risk

Each trade risks 1% of the account, with a stop three average daily ranges below the entry price. We hold at most 8 stocks, 2 per sector. Once the account is 10% below its peak, new trades risk half as much. A 5% loss in a month stops new buys until the next month, and at 20% we sell everything and stop. On unseen data the worst fall was 15.4%. It would have been 18.5% without the half-risk rule and 17.8% without the sector limit.

## Keeping the test honest

We used the Nifty 50 members of each day, including companies that later left, and every order fills at the next morning's open. Each trade pays 0.32% a round trip in taxes, exchange charges and slippage. The 2025–26 data was opened once. A fingerprint of the rules was saved then, so changing any rule makes the final test report its seal as broken.

## Result

In 2020–24 the worst fall was 16.2%, against 38.4% for the Nifty 50. On unseen data the average month was −0.2% against our 1.5% target. The account limit held. The profit did not: gains above 20% fell from 18% of trades to 1%, so nothing paid for the small losses. We did not re-tune.

## Limits

Ten trades made 80% of the development profit. We tried about 65 variations on 2020–24, so that figure flatters us. Two unseen years is a short test. Dividends, taxes on profit and brokerage are left out. A stop cannot protect against an overnight gap: 6 of 287 trades lost more than 1% of the account, the worst 1.47%.

## Left out, and why

- **Short selling.** An ordinary Indian cash account cannot stay short overnight.
- **Machine learning.** Seven years of data is too little to trust it.
- **News sentiment.** It is hard to prove what was known on the day, so it is easy to cheat by accident.
- **Live trading.** The brief says no real money.

## AI log

We used Claude to find data, write the code, tests and demo, and draft this page. This is what it got wrong, and what we changed.

| What it got wrong | What we changed |
| --- | --- |
| The first sell rule traded on noise: 6.3% a year and a forced halt in 2022 | Widened the gap between buy and sell, taking it from the middle of a stable range |
| Position sizes ignored trading costs, so 32 trades broke the 1% limit | Added costs to the risk sum. Two breaches were left, both price gaps |
| It trusted a source whose delivery counts were up to 19 times too high on two dates | Rebuilt those dates from raw NSE files |
| A holding in HDFC Ltd could never be sold after its merger | Sold it at the last traded price |
| The report rounded a +1.47% month to +1.5%, so a missed target looked met | Two decimals, each marked met or missed |
| The luck test started a worker on every processor core and ran out of memory | At most 4 workers |

**My part.** I chose the five factors, the three-of-five vote and the name. I threw out two demo designs that were hard to read and asked for the opening film and a plainer page. I rejected a tighter stop that tested better (24% a year), as picking the best cell is overfitting, and would not re-tune after the final test failed. Pausing at the monthly target added nothing. The AI may have read about 2025–26 in its training, so "unseen" means unseen by the rules.
