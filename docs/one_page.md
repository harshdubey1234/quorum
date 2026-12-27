# Quorum: design, limits and AI log

**Design.** After every close, five factors vote from −1 to +1 on each Nifty 50 stock. A buy needs a score of 0.25 and three factors in favour. A holding is sold at −0.20. The gap stops the system trading on noise. Weights are equal, because fitted weights are the easiest way to fool yourself.

- **Leadership:** six-month strength. Big investors buy slowly, so strength tends to last.
- **Dip:** cheaper than last week. It stops us chasing a stock on its best day.
- **Breadth:** share of stocks in long uptrends. A wide advance is safer than a narrow one.
- **Calm:** VIX against its 50-day average. We prefer buying as fear fades, not as it builds.

**Our own factor: Take-home.** NSE publishes how many traded shares buyers actually kept, rather than flipping the same day. A shop that sells more goods with fewer returns has real customers. We compare a stock's last 10 days with its own 60-day habit. It was the only factor that clearly helped in both periods.

**Risk.** Each trade risks 1% of the account, with a stop three average daily ranges below entry. At most 8 stocks, 2 per sector. New trades risk half as much once the account is 10% below its peak. A 5% monthly loss stops new buys. At 20% everything is sold and trading stops. On unseen data the worst fall was 15.4%. Without the half-risk rule it would have been 18.5%, and without the sector limit 17.8%.

**Result.** 2020–24: +18.2% a year (Nifty 50: +14.1%), largest drawdown −16.2% (Nifty: −38.4%). Unseen 2025–26: **−3.2% a year (Nifty: +3.9%)**, average month −0.2% against a 1.5% target. The account limit held. The profit did not. Gains above 20% fell from 18% of trades to 1%, so nothing paid for the small losses. We did not re-tune.

**Limits.** Ten trades made 80% of the development profit. We tried about 65 variations on 2020–24, so that figure flatters us. Two unseen years is a short test. Dividends, taxes on profit and brokerage are left out. Stops cannot protect against overnight gaps: 6 of 287 trades lost more than 1%, at worst 1.47%.

**Left out, and why.**

- Short selling: an ordinary Indian cash account cannot stay short overnight.
- Machine learning: seven years of data is too little to trust it.
- News sentiment: hard to prove what was known on the day, so easy to cheat by accident.
- Live trading: the brief says no real money.

**AI log.** We used Claude to find data, write the code, tests and demo, and draft this page.

| What it got wrong | What changed |
| --- | --- |
| First sell rule traded on noise: 6.3% a year and a forced halt in 2022 | Wider gap between buy and sell, from the middle of a stable range |
| Position sizes ignored trading costs, so 32 trades broke the 1% limit | Costs added to the risk sum; 2 breaches left, both gaps |
| Trusted a source whose delivery counts were up to 19 times too high on two dates | Rebuilt from raw NSE files |
| A holding in HDFC Ltd could never be sold after its merger | Sold at the last traded price |
| Report rounded a +1.47% month to +1.5%, so a missed target looked met | Two decimals, marked met or missed |
| Luck test started a worker on every processor core and ran out of memory | At most 4 workers |

Rejected: a tighter stop that tested better (24% a year), since picking the best cell is overfitting; pausing at the monthly target, which added nothing; re-tuning after the final test failed; and two earlier demo designs that were hard to read. The AI may also have read about 2025–26 in training. "Unseen" means unseen by the rules.
