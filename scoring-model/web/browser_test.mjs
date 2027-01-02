import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
const p = await b.newPage(); p.on('console', (m) => console.log('console:', m.text())); p.on('pageerror', (e) => console.log('pageerror:', e.message));
await p.goto(process.argv[2] || 'http://127.0.0.1:8765/test.html');
await p.waitForFunction(() => document.getElementById('out').textContent.includes('"done"'), { timeout: 300000 });
console.log(await p.$eval('#out', (e) => e.textContent)); await b.close();
