import test from 'node:test';
import assert from 'node:assert/strict';
import {navigationFolderKey,readNavigationFolder,writeNavigationFolder} from '../src/utils/navigationPreference.ts';

test('folder choices survive navigation and remain isolated by store, role and group',()=>{
 const data=new Map();const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)};
 const a=navigationFolderKey('store-a:owner:food','Cardápio e estoque');
 writeNavigationFolder(storage,a,true);
 assert.equal(readNavigationFolder(storage,a,false),true);
 assert.equal(readNavigationFolder(storage,navigationFolderKey('store-b:owner:food','Cardápio e estoque'),false),false);
 assert.equal(readNavigationFolder(storage,navigationFolderKey('store-a:kitchen:food','Cardápio e estoque'),false),false);
 assert.equal(readNavigationFolder(storage,navigationFolderKey('store-a:owner:food','Loja e recebimentos'),false),false);
 writeNavigationFolder(storage,a,false);assert.equal(readNavigationFolder(storage,a,true),false);
});

test('disabled, unavailable or malformed browser storage keeps navigation usable',()=>{
 assert.equal(readNavigationFolder(null,'folder',true),true);
 assert.equal(readNavigationFolder({getItem:()=>'{broken'},'folder',false),false);
 assert.equal(readNavigationFolder({getItem:()=>{throw Error('blocked')}},'folder',true),true);
 assert.doesNotThrow(()=>writeNavigationFolder({setItem:()=>{throw Error('blocked')}},'folder',true));
});

test('folder key encoding prevents ambiguous scope and label boundaries',()=>{
 assert.notEqual(navigationFolderKey('a:b','c'),navigationFolderKey('a','b:c'));
});
