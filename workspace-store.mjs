const schema=`
  CREATE TABLE IF NOT EXISTS veloce_workspace (
    id smallint PRIMARY KEY CHECK (id = 1),
    revision bigint NOT NULL DEFAULT 0,
    document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object'),
    updated_at timestamptz NOT NULL DEFAULT now()
  )
`;

export async function openNeonWorkspace(databaseUrl, initial, {connect}={}) {
  const url=new URL(databaseUrl);
  if(!['postgresql:','postgres:'].includes(url.protocol) || !url.hostname || !url.username || !url.password)
    throw new Error('DATABASE_URL 必須是有效的 PostgreSQL 連線字串');
  if(!connect)({neon:connect}=await import('@neondatabase/serverless'));
  const sql=connect(databaseUrl);
  const query=(text,values=[])=>sql.query(text,values,{fetchOptions:{signal:AbortSignal.timeout(12000)}});
  await query(schema);
  await query('INSERT INTO veloce_workspace (id, document) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING',[JSON.stringify(initial)]);
  const [row]=await query('SELECT revision, document FROM veloce_workspace WHERE id = 1');
  if(!row || !Number.isSafeInteger(Number(row.revision)))throw new Error('Neon 工作區版本無效');
  let revision=Number(row.revision);

  return {
    data:validateWorkspace(row.document),
    async save(snapshot){
      const updated=await query(
        'UPDATE veloce_workspace SET document = $1::jsonb, revision = revision + 1, updated_at = now() WHERE id = 1 AND revision = $2 RETURNING revision',
        [JSON.stringify(snapshot),revision],
      );
      if(updated.length!==1)throw new Error('Neon 工作區已由其他程序更新');
      revision=Number(updated[0].revision);
    },
    async importIntoEmpty(snapshot){
      validateWorkspace(snapshot);
      const updated=await query(
        `UPDATE veloce_workspace SET document = $1::jsonb, revision = revision + 1, updated_at = now()
         WHERE id = 1 AND revision = $2 AND jsonb_array_length(document->'members') = 0
           AND jsonb_array_length(document->'accounts') = 0 AND jsonb_array_length(document->'conversations') = 0
         RETURNING revision`,
        [JSON.stringify(snapshot),revision],
      );
      if(updated.length!==1)throw new Error('Neon 工作區已有資料或版本變更，匯入已取消');
      revision=Number(updated[0].revision);
    },
  };
}

export function validateWorkspace(value){
  if(!value || typeof value!=='object' || ![value.accounts,value.conversations,value.members,value.invites,value.audit].every(Array.isArray))
    throw new Error('資料不是有效的 Veloce 工作區');
  return value;
}

export function newWorkspace(){
  return {
    accounts:[],conversations:[],drafts:{},read:{},audit:[],events:{},requests:{},
    language:'zh-Hant',large:false,members:[],invites:[],
  };
}

