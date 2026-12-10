import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";
test("mobile navigation exposes primary marketplace actions once",async()=>{const a=await readFile(new URL("../src/App.jsx",import.meta.url),"utf8");assert.equal((a.match(/className="mobile-bottom-nav"/g)||[]).length,1);for(const s of ["Home","Saved","Sell","Messages","Account"])assert.ok(a.includes('ui("'+s+'")'));assert.match(a,/openPostForm\(\)/);assert.match(a,/openMyAds\(\)/);});
test("mobile labels are available in all supported languages",()=>{for(const l of ["EN","KA","RU"])for(const s of ["Home","Saved","Sell","Account","Main navigation"])assert.ok(translate(l,s));});
test("mobile layout supports safe areas",async()=>{const c=await readFile(new URL("../src/mobile-app.css",import.meta.url),"utf8");const h=await readFile(new URL("../index.html",import.meta.url),"utf8");assert.match(c,/safe-area-inset-bottom/);assert.match(h,/viewport-fit=cover/);});