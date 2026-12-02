const { scanTopCrypto } = require('./scanner');

(async () => {
  console.log('Scanning Top 40 crypto pairs on 15m & 1h...');
  const start = Date.now();
  const res = await scanTopCrypto(['15m', '1h'], 40);
  const elapsed = ((Date.now() - start) / 1000).toFixed(2);

  console.log(`Scanned ${res.pairsCount} pairs in ${elapsed}s`);
  console.log(`Fresh Golden/Death Crosses: ${res.crosses.length}`);
  for (const c of res.crosses.slice(0, 5)) {
    console.log(
      `  [${c.timeframe}] ${c.symbol} ${c.crossType} (${c.barsAgo} bars ago) | Confluence: ${c.confluence.score}/3 | Win Prob: ${c.successProbability}% | RSI: ${c.rsi.toFixed(1)} | VWAP: ${c.vwap.toFixed(4)} | Entry: ${c.trade.entry} SL: ${c.trade.stopLoss.toFixed(4)} TP: ${c.trade.takeProfit.toFixed(4)}`
    );
  }
  console.log(`Near Crossovers: ${res.nearCrosses.length}`);
  for (const n of res.nearCrosses.slice(0, 5)) {
    console.log(
      `  [${n.timeframe}] ${n.symbol} spread=${n.spreadPct.toFixed(3)}% | ${n.direction} (${n.confluence.score}/3, ${n.successProbability}% prob) | RSI: ${n.rsi.toFixed(1)}`
    );
  }
})();
