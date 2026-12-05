import test from 'node:test';
import assert from 'node:assert/strict';
import {publicSale} from '../lib/public-sale.ts';

const player={id:'p1',name:'Player One',category:'Bowler',basePrice:100};
const purchased={id:player.id,name:player.name,category:player.category,soldPrice:1200};
const snapshot=(currentPlayer=null,players=[])=>({publication:{status:'LIVE'},currentPlayer,teams:[{id:'t1',name:'Winning Team',players}]});

test('completed sale retains the player, purchasing team and final price until next selection',()=>{
 const sold=snapshot(null,[purchased]);
 const result=publicSale(snapshot(player),sold,null);
 assert.equal(result.player.name,'Player One');
 assert.equal(result.player.soldPrice,1200);
 assert.equal(result.team.name,'Winning Team');
 assert.deepEqual(publicSale(sold,sold,result),result);
 assert.equal(publicSale(sold,snapshot({...player,id:'p2'},[purchased]),result),null);
});
test('unsold players and initial squad data do not produce a sold message',()=>{
 assert.equal(publicSale(snapshot(player),snapshot(),null),null);
 assert.equal(publicSale(null,snapshot(null,[purchased]),null),null);
});
test('reconnect can recover a single new signing without guessing between multiple sales',()=>{
 assert.equal(publicSale(snapshot(),snapshot(null,[purchased]),null).player.id,player.id);
 assert.equal(publicSale(snapshot(),snapshot(null,[purchased,{...purchased,id:'p2'}]),null),null);
});
test('undo, release, reset and completed auctions clear the sale message',()=>{
 const sold=snapshot(null,[purchased]);
 const result=publicSale(snapshot(player),sold,null);
 assert.equal(publicSale(sold,snapshot(),result),null);
 assert.equal(publicSale(sold,snapshot(player),result),null);
 assert.equal(publicSale(sold,{...sold,publication:{status:'COMPLETE'}},result),null);
});
