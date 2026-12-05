import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function enableFastStart(directory) {
 const file=join(directory,'src/server.js');let server=await readFile(file,'utf8');
 const original="    const store=await new MongoAuctionStore(connection.client,connection.db).open(await readLegacySeed());\n    const admins=await new AdminService(connection.db,{secure:process.env.COOKIE_SECURE==='true'}).open();";
 if(server.includes(original))server=server.replace(original,"    const seed=await readLegacySeed();\n    const [store,admins]=await Promise.all([\n      new MongoAuctionStore(connection.client,connection.db).open(seed),\n      new AdminService(connection.db,{secure:process.env.COOKIE_SECURE==='true'}).open(),\n    ]);");
 server=server.replace("  } catch {socket.destroy();}","  } catch(error) {console.error('Auction socket upgrade failed:',error.name,error.code || 'Check backend initialization');socket.destroy();}");
 await writeFile(file,server);
 const adminFile=join(directory,'src/admin.js');let admin=await readFile(adminFile,'utf8');
 const indexes=admin.match(/    await this\.db\.collection\('admins'\)\.createIndex\(\{ username:[\s\S]*?    await this\.db\.collection\('login_attempts'\)\.createIndex\([^\n]+;/)?.[0];
 if(indexes)admin=admin.replace(indexes,'    await Promise.all([\n'+indexes.split('\n').map(line=>'      '+line.trim().replace(/^await /,'').replace(/;$/,',')).join('\n')+'\n    ]);');
 await writeFile(adminFile,admin);
}
