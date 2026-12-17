const { createClient } = require('@supabase/supabase-js');
function db(){const url=process.env.SUPABASE_URL;const key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!key)throw new Error('Missing Supabase server environment variables');return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})}
function json(res,status,data){res.status(status).setHeader('Content-Type','application/json; charset=utf-8').setHeader('Cache-Control','no-store').send(JSON.stringify(data))}
function method(req,res,allowed){if(!allowed.includes(req.method)){res.setHeader('Allow',allowed.join(', '));json(res,405,{error:'Method not allowed'});return false}return true}
module.exports={db,json,method};
