const {rows,plan}=require('../src/lib/group-seed.cjs');
// The caller supplies an already authorized database and a private backup path.
async function migrate(db,version,path,rollback=false){
 const fs=require('node:fs');
 const {sql}=require('drizzle-orm');
 return db.transaction(async tx=>{
  const [{doc}]=await tx.execute(sql`select doc from onework_private.cms where id=1 for update`);
  if(doc.version!==version)throw Error('stale');
  let next;
  if(rollback){
   const saved=JSON.parse(fs.readFileSync(path,'utf8'));
   require('node:assert/strict').deepEqual(plan(saved,saved.version),doc);
   next={...saved,version:version+1};
  }else{
   next=plan(doc,version);
   if(doc===next)return version;
   fs.writeFileSync(path,JSON.stringify(doc),{flag:'wx',mode:0o600});
  }
  const result=await tx.execute(sql`update onework_private.cms set doc=${JSON.stringify(next)}::jsonb where id=1 and (doc->>'version')::int=${version} returning id`);
  if(!result.length)throw Error('stale');
  return next.version;
 });
}
module.exports={rows,plan,migrate};
