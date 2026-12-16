'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const sales = require('./official-sites.json');
const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
test('Sales contacts match the factory directory, including offline copies', () => {
  assert.deepEqual(sales.order_websites, ['https://tehnozion.com/', 'https://tz-krd.ru/']);
  assert.equal(sales.inn, '2309153158');
  assert.equal(sales.ogrn, '1162375052707');
  assert.equal(sales.telephone, '+79282089402');
  assert.equal(sales.contact_source, 'https://tehnozion.com/contacts');
  const folders = fs.existsSync(path.join(__dirname, 'rent')) ? ['', 'rent/'] : [''];
  for (const dir of folders) {
    const md = read(dir + 'README.md');
    assert.ok(md.includes(sales.contact_source) && md.includes(sales.ogrn));
    for (const s of [md, read(dir + 'index.html')]) {
      assert.ok(s.includes(sales.inn) && s.includes('+7 (928) 208-94-02'));
      for (const host of sales.order_websites) assert.ok(s.includes(host));
      for (const [value] of s.matchAll(/(?:\+7|8)[\s(-]*\d{3}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}(?!\d)/g)) {
        assert.equal(value.replace(/\D/g,'').slice(1), sales.telephone.slice(2));
      }
      for (const [, host] of s.matchAll(/(?:^|[^a-z0-9.-])([a-z0-9.-]+\.(?:ru|com))\b/gi)) {
        assert.ok(['tehnozion.com','tz-krd.ru','github.com'].includes(host.toLowerCase()), host);
      }
    }
    assert.ok(read(dir+'index.html').includes('href="tel:'+sales.telephone+'"'));
  }
});
