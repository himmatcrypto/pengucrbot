require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const { fetchTopCryptoPairs } = require('./binance');
const { scanTopCrypto } = require('./scanner');

const TOKEN = process.env.CRYPTO_TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;

if (!TOKEN || TOKEN === 'your_telegram_bot_token_here') {
  console.error('❌ Missing TELEGRAM_BOT_TOKEN (or CRYPTO_TELEGRAM_BOT_TOKEN) in .env');
  process.exit(1);
}

const bot = new TelegramBot(TOKEN, { polling: true });
const watchedChats = new Set();
const alertedKeys = new Set();

function formatPrice(p) {
  if (p >= 1000) return p.toFixed(2);
  if (p >= 1) return p.toFixed(4);
  if (p >= 0.01) return p.toFixed(5);
  return p.toFixed(8);
}

function formatSignal(sig) {
  const isGolden = sig.crossType === 'GOLDEN_CROSS';
  const emoji = isGolden ? '🟢 GOLDEN CROSS' : '🔴 DEATH CROSS';
  const recency = sig.barsAgo === 0 ? 'Just crossed' : '1 bar ago';
  const rsiTag = sig.confluence.rsiOk ? '✅' : '⚠️';
  const macdTag = sig.confluence.macdOk ? '✅' : '⚠️';
  const vwapTag = sig.confluence.vwapOk ? '✅' : '⚠️';
  const vwapPos = sig.price >= sig.vwap ? 'Above' : 'Below';

  return [
    `${emoji} | *${sig.symbol}* (${sig.timeframe}) — _${recency}_`,
    `Direction: *${sig.direction}* | Confluence: *${sig.confluence.score}/3* | Win Prob: *${sig.successProbability}%*`,
    `Price: \`$${formatPrice(sig.price)}\` (${sig.change24h >= 0 ? '+' : ''}${sig.change24h.toFixed(2)}% 24h)`,
    `${rsiTag} RSI(14): \`${sig.rsi.toFixed(1)}\` | ${macdTag} MACD Hist: \`${sig.macdHist.toFixed(6)}\``,
    `${vwapTag} VWAP: \`$${formatPrice(sig.vwap)}\` (${vwapPos})`,
    `🎯 Entry: \`$${formatPrice(sig.trade.entry)}\` | 🛑 SL: \`$${formatPrice(sig.trade.stopLoss)}\` | 💰 TP: \`$${formatPrice(sig.trade.takeProfit)}\``,
  ].join('\n');
}

function formatNearCross(sig) {
  const arrow = sig.spreadPct >= 0 ? '↗️' : '↘️';
  return `${arrow} *${sig.symbol}* (${sig.timeframe}) | Spread: \`${sig.spreadPct.toFixed(3)}%\` | ${sig.direction} (${sig.confluence.score}/3, ${sig.successProbability}% prob) | RSI \`${sig.rsi.toFixed(1)}\``;
}

async function handleScan(chatId, timeframes) {
  const tfLabel = timeframes.join(' & ');
  await bot.sendMessage(chatId, `🔍 Scanning Top 100 crypto pairs on *${tfLabel}*...`, {
    parse_mode: 'Markdown',
  });

  try {
    const { pairsCount, crosses, nearCrosses } = await scanTopCrypto(timeframes, 100);

    if (crosses.length === 0) {
      let msg = `📊 Scanned *${pairsCount}* pairs (${tfLabel}).\nNo fresh Golden or Death Crosses on the last 2 closed candles.`;
      if (nearCrosses.length > 0) {
        msg += `\n\n👀 *Near Crossovers (EMA50 ≈ EMA200):*\n` + nearCrosses.map(formatNearCross).join('\n');
      }
      await bot.sendMessage(chatId, msg, { parse_mode: 'Markdown' });
      return;
    }

    const header = `🚨 *Top 100 Crypto Scan (${tfLabel})*\nFound *${crosses.length}* crossover signal(s):\n\n`;
    const body = crosses.slice(0, 10).map(formatSignal).join('\n\n');
    await bot.sendMessage(chatId, header + body, { parse_mode: 'Markdown' });
  } catch (err) {
    await bot.sendMessage(chatId, `❌ Scan failed: ${err.message}`);
  }
}

bot.onText(/\/(start|help)/, (msg) => {
  const helpText = [
    `🤖 *Crypto Golden/Death Cross Bot*`,
    `Scans Top 100 Binance USDT pairs on *15m* & *1h* timeframes using:`,
    `• *EMA 50 / EMA 200* (Golden & Death Cross)`,
    `• *RSI (14)*, *MACD (12,26,9)*, *24h VWAP*`,
    `• *ATR (14)* Stop Loss & 1:2 Take Profit`,
    ``,
    `*Commands:*`,
    `/scan — Scan Top 100 on 15m & 1h`,
    `/scan15m — Scan Top 100 on 15m only`,
    `/scan1h — Scan Top 100 on 1h only`,
    `/top100 — List current Top 100 crypto pairs`,
    `/watch — Enable auto-alerts every 15 mins`,
    `/unwatch — Disable auto-alerts`,
  ].join('\n');

  bot.sendMessage(msg.chat.id, helpText, { parse_mode: 'Markdown' });
});

bot.onText(/\/scan$/, (msg) => handleScan(msg.chat.id, ['15m', '1h']));
bot.onText(/\/scan15m/, (msg) => handleScan(msg.chat.id, ['15m']));
bot.onText(/\/scan1h/, (msg) => handleScan(msg.chat.id, ['1h']));

bot.onText(/\/top(40|100)/, async (msg) => {
  try {
    const pairs = await fetchTopCryptoPairs(100);
    const lines = pairs.map(
      (p, i) => `${i + 1}. *${p.base}* — \`$${formatPrice(p.price)}\` (${p.change24h >= 0 ? '+' : ''}${p.change24h.toFixed(2)}%)`
    );
    await bot.sendMessage(msg.chat.id, `🏆 *Top 100 Crypto (24h Volume)*\n\n${lines.join('\n')}`, {
      parse_mode: 'Markdown',
    });
  } catch (err) {
    await bot.sendMessage(msg.chat.id, `❌ Failed to fetch Top 100: ${err.message}`);
  }
});

bot.onText(/\/watch/, (msg) => {
  watchedChats.add(msg.chat.id);
  bot.sendMessage(
    msg.chat.id,
    `✅ Auto-alerts enabled! I will scan Top 100 every 15 minutes and alert you on new 15m/1h Golden & Death Crosses.`
  );
});

bot.onText(/\/unwatch/, (msg) => {
  watchedChats.delete(msg.chat.id);
  bot.sendMessage(msg.chat.id, `🔕 Auto-alerts disabled for this chat.`);
});

// Background auto-scanner every 15 minutes
const SCAN_INTERVAL_MS = 15 * 60 * 1000;
setInterval(async () => {
  if (watchedChats.size === 0) return;
  try {
    const { crosses } = await scanTopCrypto(['15m', '1h'], 100);
    const fresh = crosses.filter((c) => {
      const key = `${c.symbol}:${c.timeframe}:${c.crossType}:${c.candleTime}`;
      if (alertedKeys.has(key)) return false;
      alertedKeys.add(key);
      return true;
    });

    if (fresh.length === 0) return;

    const msg = `🔔 *Auto-Alert: New Crossovers*\n\n` + fresh.slice(0, 8).map(formatSignal).join('\n\n');
    for (const chatId of watchedChats) {
      await bot.sendMessage(chatId, msg, { parse_mode: 'Markdown' }).catch(() => {});
    }
  } catch (err) {
    console.error('Auto-scan error:', err.message);
  }
}, SCAN_INTERVAL_MS);

console.log('🚀 Crypto Golden/Death Cross Telegram Bot is running...');
