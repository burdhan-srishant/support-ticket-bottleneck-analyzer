import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import initSqlJs from 'sql.js/dist/sql-wasm-inline.js';

const SQL = await initSqlJs();
const [schema, demo, query] = await Promise.all(['model','demo','report'].map(name => readFile(new URL('../data/' + name + '.sql',import.meta.url),'utf8')));
const snapshot = 30 * 1440;
const run = (db, options = {}) => JSON.parse(db.exec(query,{
  ':as_of':snapshot, ':since':2 * 1440, ':issue':'all', ':priority':'all', ':wait_limit':240,
  ...options,
})[0].values[0][0]);
function withDb(useDemo, fn) {
  const db = new SQL.Database();
  try {
    db.run(schema);
    if (useDemo) db.run(demo);
    else db.run("INSERT INTO queues VALUES ('a','Intake',1),('b','Triage',2),('c','Specialist',3); INSERT INTO priorities VALUES ('urgent',480),('standard',1440)");
    fn(db);
  } finally { db.close(); }
}

test('demo cohort contains 112 tickets and exposes the intended operational bottleneck', () => withDb(true, db => {
  const report = run(db);
  assert.equal(report.total,112);
  assert.equal(report.open,8);
  assert.equal(report.routes[0].source,'Triage');
  assert.equal(report.routes[0].destination,'Specialist');
  assert.equal(report.issues[0].issue,'Account access');
  assert.equal(report.issues.reduce((sum,issue) => sum + issue.breaches,0),report.breaches);
  assert.equal(report.tickets.length,report.breaches);
  assert.deepEqual(report.tickets.map(t => t.late),report.tickets.map(t => t.late).sort((a,b) => b-a));
  assert.equal(db.exec('PRAGMA foreign_key_check').length,0);
}));

test('opening window, priority and issue stack, and empty cohorts stay empty', () => withDb(true,db => {
  assert.equal(run(db,{':since':snapshot-7*1440}).total,28);
  const result = run(db,{':priority':'urgent',':issue':'Account access'});
  assert.ok(result.total > 0 && result.total < 112);
  assert.ok(result.tickets.every(t => t.priority==='urgent' && t.issue==='Account access'));
  assert.deepEqual(run(db,{':issue':'Nonexistent'}),{total:0,open:0,breaches:0,rate:null,routes:[],issues:[],tickets:[]});
}));

test('SLA is strict, excludes future openings, and uses snapshot age for still-open tickets', () => withDb(false,db => {
  db.run("INSERT INTO tickets VALUES (1,'A','urgent',0,480),(2,'A','urgent',0,481),(3,'A','urgent',10,NULL),(4,'A','urgent',11,520),(5,'A','urgent',491,NULL),(6,'A','urgent',12,600)");
  const report = run(db,{':since':0,':as_of':491});
  assert.equal(report.total,5);
  assert.equal(report.open,3);
  assert.deepEqual(report.tickets.map(t => [t.id,t.open,t.late]),[[2,0,1],[3,1,1]]);
  assert.equal(run(db,{':since':11,':as_of':491}).total,2);
}));

test('nearest-rank p90, strict delay threshold, and snapshot-aware routing', () => withDb(false,db => {
  const gaps = [10,20,30,40,50,60,70,80,90,100];
  gaps.forEach((gap,i) => {
    const id = i+1;
    db.run("INSERT INTO tickets VALUES (?,'A','urgent',0,NULL)",[id]);
    db.run("INSERT INTO queue_visits VALUES (?,1,'a',0,10),(?,2,'b',?,NULL)",[id,id,10+gap]);
  });
  db.run("INSERT INTO tickets VALUES (11,'A','urgent',0,NULL),(12,'A','urgent',0,NULL),(13,'A','urgent',0,NULL); INSERT INTO queue_visits VALUES (11,1,'a',0,10),(11,2,'b',400,NULL),(12,1,'a',0,10),(12,2,'a',99,NULL),(13,1,'a',0,100),(13,2,'b',99,NULL)");
  const options = {':since':0,':as_of':110,':wait_limit':60};
  const report = run(db,options);
  assert.deepEqual(report.routes,[{source:'Intake',destination:'Triage',n:10,average:55,p90:90,slow:4}]);
  assert.equal(run(db,{...options,':wait_limit':90}).routes[0].slow,1);
  assert.equal(run(db,{...options,':as_of':400}).routes[0].n,11);
}));
