'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const html = read('index.html');
const readme = read('README.md');
const scripts = Object.fromEntries([...html.matchAll(/<script id="(\w+)">([\s\S]*?)<\/script>/g)].map(m=>[m[1],m[2]]));
const ctx = vm.createContext({});
vm.runInContext(scripts.logic,ctx);
const {prepare,letter} = ctx;

test('unspecified fields become questions and empty groups never imply no load', () => {
  const report = prepare({groups:[{}, {name:'  '}]});
  const text = letter(report);
  assert.equal(report.groups.length,0);
  assert.equal(report.requested.length,0);
  assert.equal(report.optional.length,5);
  assert.ok(report.missing.length>=7);
  assert.match(text,/Какие группы нагрузок/);
  assert.doesNotMatch(text,/undefined|null|NaN|60 секунд/);
  assert.throws(()=>prepare({scope:'constructor'}),/Неизвестный вариант/);
});
test('existing station and separately procured features require responsibility checks', () => {
  const ats = prepare({scope:'ats',existing:'old'});
  assert.match(ats.notes.join(' '),/кем обеспечивается автозапуск/);
  assert.match(ats.notes.join(' '),/подтвердить совместимость/);
  assert.match(ats.missing.join(' '),/Какие паспорта/);
  assert.match(prepare({scope:'start'}).notes.join(' '),/кто отвечает за смену/);
  assert.doesNotMatch(prepare({existing:'new'}).missing.join(' '),/Какие паспорта/);
});
test('twelve groups accepted, thirteen rejected', () => {
  const row = {name:'Цех', priority:'required',gap:'specified',detail:'Требование проекта — 30 с'};
  assert.equal(prepare({groups:Array(12).fill(row)}).groups.length,12);
  assert.throws(()=>prepare({groups:Array(13).fill(row)}),/12 групп/);
  assert.throws(()=>prepare({groups:{}}),/групп/);
});
test('interruption-free, managed and timed groups have specific follow-up questions', () => {
  const report = prepare({groups:[
    {name:'Диспетчерская',priority:'required',gap:'zero'},
    {name:'Подсобный участок',priority:'managed',gap:'flexible'},
    {name:'Упаковка',priority:'required',gap:'specified'},
    {name:'Ворота',priority:'required',gap:'specified',detail:'По документу заказчика — 45 секунд'}
  ]});
  assert.match(report.notes.join(' '),/Группа 1.*непрерывности/);
  assert.match(report.notes.join(' '),/Группа 2.*ограничения/);
  assert.match(report.missing.join(' '),/Группа 3.*предел времени/);
  assert.doesNotMatch(report.missing.join(' '),/Группа 4/);
  assert.match(letter(report),/45 секунд/);
});
test('excluded groups do not create false continuity assurances', () => {
  const report = prepare({groups:[{name:'Наружный экран',priority:'excluded',gap:'zero'}]});
  assert.match(report.missing.join(' '),/Все группы исключены/);
  assert.equal(report.groups[0].interruption,'резерв не запрашивается');
  assert.doesNotMatch(letter(report),/Перерыв недопустим/);
});
test('every selection separates included and optional documents', () => {
  const keys=['scope','report','alerts','docs','service'];
  for(let n=0;n<32;n++) {
    const requested = keys.filter((_,idx)=>Boolean(n & (1<<idx)));
    const report = prepare({requested});
    assert.equal(report.requested.length,requested.length);
    assert.equal(report.requested.length+report.optional.length,5);
    assert.ok(report.requested.every(line=>report.optional.every(title=>!line.startsWith(title))));
    const text=letter(report);
    for(const entry of report.requested.concat(report.optional))assert.ok(text.includes(entry));
    assert.equal(text.includes('Просим включить в расчёт'),n!==0);
    assert.equal(text.includes('Просим отдельно оценить необходимость'),n!==31);
  }
});
test('complete request preserves facts and commercial terms in TXT and JSON', () => {
  const report = prepare({
    place:' Склад в Туле ',scope:'full',existing:'new',sources:'Сеть',notice:'Диспетчер',
    groups:[{name:'Группа А',priority:'required',gap:'specified',detail:'По ТЗ до 60 секунд'}],
    requested:['scope','report'],acceptance:'По плану заказчика',terms:'Выезд отдельно'
  });
  const json=JSON.parse(JSON.stringify(report));
  const txt=letter(report);
  assert.equal(json.missing.length,0);
  assert.doesNotMatch(txt,/5\. Что ещё нужно/);
  for(const entry of ['Склад в Туле','По плану заказчика','Выезд отдельно','По ТЗ до 60 секунд'])assert.ok(txt.includes(entry));
  assert.equal(txt,letter(json));
});

function fixture() {
  const nodes = {}, downloads = [], copied = [];
  function element() {
    return {value:'',options:[],children:[],events:{},style:{},textContent:'',disabled:false,checked:false,
      setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];},remove(){},focus(){},scrollIntoView(){},
      select(){this.selected=true;},setSelectionRange(){},click(){downloads.push(this.download);},
      add(option){this.options.push(option);},append(...items){this.children.push(...items);},
      replaceChildren(...items){this.children=items;}, addEventListener(event,fn){this.events[event]=fn;}
    };
  }
  for(const m of html.matchAll(/\bid="([^"]+)"/g))nodes[m[1]]=element();
  const sandbox = vm.createContext({
    document:{body:element(),getElementById:id=>nodes[id],createElement:element},
    Option:function(name,value){this.value=value;},Blob,URL:{createObjectURL:()=> 'blob:test'},setTimeout:()=>{},
    navigator:{clipboard:{writeText:async text=>copied.push(text)}}
  });
  vm.runInContext(scripts.logic,sandbox);
  vm.runInContext(scripts.ui,sandbox);
  const run = script => vm.runInContext(script,sandbox);
  return {nodes,downloads,copied,run};
}

test('wizard navigates, updates the letter, copies and exports both formats', async () => {
  const {nodes,downloads,copied,run} = fixture();
  assert.equal(nodes.step0.hidden,false);
  assert.equal(nodes.step3.hidden,true);
  nodes.example.events.click();
  nodes.next.events.click();
  assert.equal(nodes.go1['aria-current'],'step');
  assert.equal(run('parts.length'),3);
  nodes.next.events.click();
  nodes.next.events.click();
  assert.equal(nodes.go3['aria-current'],'step');
  const first=nodes.letter.value;
  assert.match(first,/Учётная система/);
  assert.match(first,/60 секунд/);
  assert.match(first,/ограничения/);
  nodes.prev.events.click();
  nodes.acceptance.value='Дополнительная запись';
  nodes.go3.events.click();
  assert.match(nodes.letter.value,/Дополнительная запись/);
  await nodes.copy.events.click();
  assert.deepEqual(copied,[nodes.letter.value]);
  nodes.txt.events.click();
  nodes.json.events.click();
  assert.deepEqual(downloads,['avr-request.txt','avr-request.json']);
  nodes.reset.events.click();
  assert.equal(nodes.letter.value,'');
  assert.equal(run('parts.length'),1);
  nodes.go3.events.click();
  assert.doesNotMatch(nodes.letter.value,/Учётная система|60 секунд|Дополнительная запись/);
});

test('group controls respect limits and manual copy is available', async () => {
  const {nodes,run} = fixture();
  for(let i=0;i<13;i++) nodes.add.events.click();
  assert.equal(run('parts.length'),12);
  assert.ok(nodes.add.disabled);
  run('parts[0].remove.events.click()');
  assert.equal(run('parts.length'),11);
  assert.equal(run('parts[0].title.textContent'),'Группа 1');
  assert.equal(nodes.add.disabled,false);
  run("parts[0].controls.priority.value='excluded'; parts[0].controls.priority.events.change()");
  assert.equal(run('parts[0].controls.gap.disabled'),true);
  nodes.go3.events.click();
  run('navigator.clipboard=undefined');
  await nodes.copy.events.click();
  assert.equal(nodes.letter.selected,true);
  assert.match(nodes.status.textContent,/выделен/);
});
test('standalone document and unique links to sales sites with correct attribution', () => {
  assert.doesNotMatch(html,/<script[^>]+src=|<iframe|<link|<form|@import|XMLHttpRequest|sendBeacon|localStorage|fetch\(|innerHTML|document\.write/gi);
  assert.match(html,/name="viewport"/);
  const seen = new Set();
  for (const source of [html, readme]) {
    const links = [...source.matchAll(/https:\/\/[^"\s)]+/g)].map(m=>new URL(m[0].replaceAll('&amp;','&')));
    const sites = new Set();
    for (const url of links) {
      if (url.hostname==='github.com') {
        assert.equal(url.pathname, '/vitalfom2004/diesel-generator-ats-spec/releases/latest/download/index.html');
        continue;
      }
      assert.ok(['tehnozion.com','tz-krd.ru'].includes(url.host));
      sites.add(url.host);
      const params = url.searchParams;
      assert.equal(params.get('utm_source'),'github');
      assert.equal(params.get('utm_medium'),'referral');
      assert.equal(params.get('utm_campaign'),'dgu_ats');
      const place = params.get('utm_content');
      assert.ok(place && !seen.has(place));
      seen.add(place);
    }
    assert.equal(sites.size,2);
  }
  for(const name of ['tehnozion.ru','kzgu.ru','kzde.ru','generator-tehnozion.ru','tehnozion-generator.ru']) {
    assert.ok(readme.includes(String.fromCharCode(96)+name+String.fromCharCode(96)));
  }
});
