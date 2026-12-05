import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareImageUpload} from '../lib/image-upload.ts';

test('small images pass through and invalid or oversized uploads fail before sending',async()=>{
 const file=new File(['small'],'photo.png',{type:'image/png'});
 assert.equal(await prepareImageUpload(file),file);
 await assert.rejects(prepareImageUpload(new File(['text'],'bad.txt',{type:'text/plain'})),/JPEG/);
 await assert.rejects(prepareImageUpload(new File([],'empty.png',{type:'image/png'})),/JPEG/);
 await assert.rejects(prepareImageUpload(new File([new Uint8Array(15*1024*1024+1)],'big.png',{type:'image/png'})),/15 MB/);
});
test('large images are resized, transparency-capable encoding is used, and memory is released',async t=>{
 const original={document:globalThis.document,Image:globalThis.Image,create:URL.createObjectURL,revoke:URL.revokeObjectURL};
 t.after(()=>{if(original.document===undefined)delete globalThis.document;else globalThis.document=original.document;if(original.Image===undefined)delete globalThis.Image;else globalThis.Image=original.Image;URL.createObjectURL=original.create;URL.revokeObjectURL=original.revoke;});
 let revoked=0,draws=0;
 URL.createObjectURL=()=> 'blob:test';URL.revokeObjectURL=()=>revoked++;
 globalThis.Image=class {naturalWidth=4000;naturalHeight=3000;set src(value){queueMicrotask(()=>this.onload());}};
 const canvas={width:0,height:0,getContext:()=>({drawImage:()=>draws++}),toBlob:(callback,type,quality)=>{assert.equal(type,'image/webp');assert.equal(quality,0.82);callback(new Blob(['compressed'],{type}));}};
 globalThis.document={createElement:()=>canvas};
 const file=new File([new Uint8Array(1024*1024)],'phone.png',{type:'image/png',lastModified:123});
 const result=await prepareImageUpload(file);
 assert.equal(canvas.width,1280);assert.equal(canvas.height,960);
 assert.equal(result.type,'image/webp');assert.equal(result.name,'phone.webp');assert.ok(result.size<file.size);assert.equal(revoked,1);assert.equal(draws,1);
 await prepareImageUpload(file,640);assert.equal(canvas.width,640);assert.equal(canvas.height,480);assert.equal(revoked,2);
 canvas.toBlob=callback=>callback(new Blob([new Uint8Array(file.size+1)],{type:'image/webp'}));
 assert.equal(await prepareImageUpload(file),file);
 globalThis.Image=class {set src(value){queueMicrotask(()=>this.onerror());}};
 await assert.rejects(prepareImageUpload(file),/could not be opened/);assert.equal(revoked,4);
});
