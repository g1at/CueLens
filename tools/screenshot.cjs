'use strict';
// Capture the real offline demo only. No imported files, predictions or devices.
const {chromium}=require('playwright-core');
const {guard}=require('../tests/videocheck.cjs');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await b.newPage({offline:true,viewport:{width:1410,height:1060},deviceScaleFactor:1.25});
  const errors=await guard(page,null);
  await page.goto(pathToFileURL(path.resolve('CueLens.html')).href);
  await page.waitForFunction(()=>sourceType==='demo'&&video.currentTime>22.6&&row&&!row.issue,null,{timeout:50000});
  assert.ok(await page.evaluate(()=>sourceType==='demo'&&window.captureCalls===0&&!row.studyModel));
  fs.mkdirSync('docs/figures',{recursive:true});
  await page.screenshot({path:'docs/figures/workspace.png',fullPage:true});
  await page.click('#toggle');
  assert.deepEqual(errors,[]);
  console.log('Offline demo captured.');
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
