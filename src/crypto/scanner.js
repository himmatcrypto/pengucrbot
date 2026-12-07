const { fetchTopCryptoPairs, fetchKlines } = require('./binance');
const { ema, rsi, macd, vwap, atr } = require('./indicators');

/**
 * Analyze a single symbol on a single timeframe ('15m' or '1h').
 * @param {{symbol: string, base: string, price: number, change24h: number, volume24h: number}} pair
 * @param {'15m'|'1h'} timeframe
 */
async function analyzeSymbolTimeframe(pair, timeframe) {
  const rawCandles = await fetchKlines(pair.symbol, timeframe, 250);
  if (rawCandles.length < 205) return null;

  // Use closed candles for indicator signals to avoid repainting
  const candles = rawCandles.slice(0, -1);
  const closes = candles.map((c) => c.close);
  const lastIdx = closes.length - 1;

  const ema50 = ema(closes, 50);
  const ema200 = ema(closes, 200);
  const rsiSeries = rsi(closes, 14);
  const { macdLine, signalLine, histogram } = macd(closes, 12, 26, 9);

  const vwapWindow = timeframe === '15m' ? 96 : 24; // 24h rolling VWAP
  const vwapVal = vwap(candles, vwapWindow);
  const atrVal = atr(candles, 14);

  const e50 = ema50[lastIdx];
  const e200 = ema200[lastIdx];
  const e50Prev = ema50[lastIdx - 1];
  const e200Prev = ema200[lastIdx - 1];
  const e50Prev2 = ema50[lastIdx - 2];
  const e200Prev2 = ema200[lastIdx - 2];

  if (
    e50 === null || e200 === null ||
    e50Prev === null || e200Prev === null ||
    rsiSeries[lastIdx] === null ||
    macdLine[lastIdx] === null ||
    signalLine[lastIdx] === null ||
    vwapVal === null ||
    atrVal === null
  ) {
    return null;
  }

  const price = pair.price;
  const rsiVal = rsiSeries[lastIdx];
  const macdVal = macdLine[lastIdx];
  const macdSig = signalLine[lastIdx];
  const histVal = histogram[lastIdx];
  const histPrev = histogram[lastIdx - 1] ?? histVal;

  // Detect Golden Cross or Death Cross on latest closed candle (barsAgo = 0) or 1 candle ago (barsAgo = 1)
  let crossType = null;
  let barsAgo = null;

  if (e50 > e200 && e50Prev <= e200Prev) {
    crossType = 'GOLDEN_CROSS';
    barsAgo = 0;
  } else if (e50 < e200 && e50Prev >= e200Prev) {
    crossType = 'DEATH_CROSS';
    barsAgo = 0;
  } else if (e50Prev2 !== null && e200Prev2 !== null) {
    if (e50 > e200 && e50Prev > e200Prev && e50Prev2 <= e200Prev2) {
      crossType = 'GOLDEN_CROSS';
      barsAgo = 1;
    } else if (e50 < e200 && e50Prev < e200Prev && e50Prev2 >= e200Prev2) {
      crossType = 'DEATH_CROSS';
      barsAgo = 1;
    }
  }

  const spreadPct = ((e50 - e200) / e200) * 100;
  const trend = e50 >= e200 ? 'BULLISH' : 'BEARISH';

  // Confluence checks for LONG vs SHORT
  const direction = crossType === 'GOLDEN_CROSS'
    ? 'LONG'
    : crossType === 'DEATH_CROSS'
      ? 'SHORT'
      : trend === 'BULLISH' ? 'LONG' : 'SHORT';

  let rsiOk = false;
  let macdOk = false;
  let vwapOk = false;

  if (direction === 'LONG') {
    rsiOk = rsiVal >= 35 && rsiVal <= 70;
    macdOk = macdVal > macdSig || histVal > histPrev;
    vwapOk = price > vwapVal;
  } else {
    rsiOk = rsiVal >= 30 && rsiVal <= 65;
    macdOk = macdVal < macdSig || histVal < histPrev;
    vwapOk = price < vwapVal;
  }

  const confluenceScore = (rsiOk ? 1 : 0) + (macdOk ? 1 : 0) + (vwapOk ? 1 : 0);

  // Heuristic probability of trade success (40% - 92%) based on indicator confluence
  let prob = 42;
  if (crossType !== null) prob += barsAgo === 0 ? 12 : 7;
  if (rsiOk) {
    const idealRsi = direction === 'LONG' ? rsiVal >= 45 && rsiVal <= 62 : rsiVal >= 38 && rsiVal <= 55;
    prob += idealRsi ? 14 : 9;
  }
  if (macdOk) {
    const strongMacd = direction === 'LONG'
      ? macdVal > macdSig && histVal > histPrev
      : macdVal < macdSig && histVal < histPrev;
    prob += strongMacd ? 14 : 9;
  }
  if (vwapOk) prob += 10;
  const successProbability = Math.min(92, Math.max(35, prob));

  // Trade levels using ATR(14)
  const slDist = Math.max(atrVal * 1.5, price * 0.004);
  const tpDist = slDist * 2; // 1:2 Risk-Reward
  const stopLoss = direction === 'LONG' ? price - slDist : price + slDist;
  const takeProfit = direction === 'LONG' ? price + tpDist : price - tpDist;

  return {
    symbol: pair.symbol,
    base: pair.base,
    timeframe,
    price,
    change24h: pair.change24h,
    volume24h: pair.volume24h,
    crossType,
    barsAgo,
    trend,
    spreadPct,
    ema50: e50,
    ema200: e200,
    rsi: rsiVal,
    macd: macdVal,
    macdSignal: macdSig,
    macdHist: histVal,
    vwap: vwapVal,
    atr: atrVal,
    direction,
    successProbability,
    confluence: {
      score: confluenceScore,
      rsiOk,
      macdOk,
      vwapOk,
    },
    trade: {
      entry: price,
      stopLoss,
      takeProfit,
    },
    candleTime: candles[lastIdx].closeTime,
  };
}

/**
 * Run items through an async worker with bounded concurrency.
 */
async function mapWithConcurrency(items, concurrency, fn) {
  const results = [];
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      try {
        const res = await fn(items[current]);
        if (res) results.push(res);
      } catch {
        // Skip individual pair errors so one bad symbol doesn't abort the scan
      }
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Scan Top 100 crypto pairs across specified timeframes.
 * @param {('15m'|'1h')[]} timeframes
 * @param {number} topN
 * @returns {Promise<{pairsCount: number, crosses: any[], nearCrosses: any[], scannedAt: number}>}
 */
async function scanTopCrypto(timeframes = ['15m', '1h'], topN = 100) {
  const pairs = await fetchTopCryptoPairs(topN);
  const tasks = [];
  for (const pair of pairs) {
    for (const tf of timeframes) {
      tasks.push({ pair, tf });
    }
  }

  const allResults = await mapWithConcurrency(tasks, 8, ({ pair, tf }) =>
    analyzeSymbolTimeframe(pair, tf)
  );

  const crosses = allResults
    .filter((r) => r.crossType !== null)
    .sort((a, b) => {
      if (a.barsAgo !== b.barsAgo) return a.barsAgo - b.barsAgo;
      return b.confluence.score - a.confluence.score;
    });

  const nearCrosses = allResults
    .filter((r) => r.crossType === null && Math.abs(r.spreadPct) <= 0.15 && r.confluence.score >= 2)
    .sort((a, b) => Math.abs(a.spreadPct) - Math.abs(b.spreadPct))
    .slice(0, 8);

  return {
    pairsCount: pairs.length,
    crosses,
    nearCrosses,
    scannedAt: Date.now(),
  };
}

module.exports = {
  scanTopCrypto,
  analyzeSymbolTimeframe,
};
