/**
 * Simple Moving Average series.
 * @param {number[]} values
 * @param {number} period
 * @returns {(number|null)[]}
 */
function sma(values, period) {
  const result = new Array(values.length).fill(null);
  if (values.length < period) return result;

  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  result[period - 1] = sum / period;

  for (let i = period; i < values.length; i++) {
    sum += values[i] - values[i - period];
    result[i] = sum / period;
  }
  return result;
}

/**
 * Exponential Moving Average series.
 * @param {number[]} values
 * @param {number} period
 * @returns {(number|null)[]}
 */
function ema(values, period) {
  const result = new Array(values.length).fill(null);
  if (values.length < period) return result;

  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  result[period - 1] = prev;

  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    result[i] = prev;
  }
  return result;
}

/**
 * Wilder's Relative Strength Index (RSI).
 * @param {number[]} closes
 * @param {number} period
 * @returns {(number|null)[]}
 */
function rsi(closes, period = 14) {
  const result = new Array(closes.length).fill(null);
  if (closes.length <= period) return result;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return result;
}

/**
 * MACD (12, 26, 9).
 * @param {number[]} closes
 * @param {number} fastPeriod
 * @param {number} slowPeriod
 * @param {number} signalPeriod
 */
function macd(closes, fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  const fastEma = ema(closes, fastPeriod);
  const slowEma = ema(closes, slowPeriod);
  const macdLine = closes.map((_, i) =>
    fastEma[i] !== null && slowEma[i] !== null ? fastEma[i] - slowEma[i] : null
  );

  // Compute signal EMA only on non-null MACD values
  const validStart = macdLine.findIndex((v) => v !== null);
  const signalLine = new Array(closes.length).fill(null);
  const histogram = new Array(closes.length).fill(null);

  if (validStart !== -1) {
    const validMacd = macdLine.slice(validStart);
    const sig = ema(validMacd, signalPeriod);
    for (let i = 0; i < sig.length; i++) {
      const idx = validStart + i;
      signalLine[idx] = sig[i];
      if (sig[i] !== null && macdLine[idx] !== null) {
        histogram[idx] = macdLine[idx] - sig[i];
      }
    }
  }

  return { macdLine, signalLine, histogram };
}

/**
 * Rolling VWAP over the last `windowSize` candles.
 * @param {Array<{high: number, low: number, close: number, volume: number}>} candles
 * @param {number} windowSize
 * @returns {number|null}
 */
function vwap(candles, windowSize = 24) {
  if (!candles.length) return null;
  const slice = candles.slice(-windowSize);
  let pvSum = 0;
  let volSum = 0;
  for (const c of slice) {
    const typical = (c.high + c.low + c.close) / 3;
    pvSum += typical * c.volume;
    volSum += c.volume;
  }
  return volSum > 0 ? pvSum / volSum : null;
}

/**
 * Average True Range (ATR).
 * @param {Array<{high: number, low: number, close: number}>} candles
 * @param {number} period
 * @returns {number|null}
 */
function atr(candles, period = 14) {
  if (candles.length <= period) return null;
  const trs = [];
  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prevClose),
      Math.abs(curr.low - prevClose)
    );
    trs.push(tr);
  }
  let sum = 0;
  for (let i = 0; i < period; i++) sum += trs[i];
  let val = sum / period;
  for (let i = period; i < trs.length; i++) {
    val = (val * (period - 1) + trs[i]) / period;
  }
  return val;
}

module.exports = {
  sma,
  ema,
  rsi,
  macd,
  vwap,
  atr,
};
