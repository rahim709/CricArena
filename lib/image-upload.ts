const MAX_BYTES=15*1024*1024;

// Resize on the device so large phone photos do not cross both upload hops unchanged.
export async function prepareImageUpload(file:File,maxDimension=1280):Promise<File> {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size>MAX_BYTES)
    throw Error('Choose a JPEG, PNG or WebP image up to 15 MB.');
  if(file.size<=256*1024 || typeof document==='undefined')return file;
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();
    await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error('This image could not be opened. Choose another JPEG, PNG or WebP image.'));image.src=url;});
    const scale=Math.min(1,maxDimension/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
    const context=canvas.getContext('2d');
    if(!context)return file;
    context.drawImage(image,0,0,canvas.width,canvas.height);
    // WebP preserves transparent logo backgrounds; unsupported encoders fall back to PNG.
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',0.82));
    if(!blob || blob.size>=file.size)return file;
    const extension=blob.type==='image/webp'?'webp':'png';
    return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.'+extension,{type:blob.type,lastModified:file.lastModified});
  } finally {URL.revokeObjectURL(url);}
}
