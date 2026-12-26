/**
 * Tests notifications on this computer. It is not part of a release.
 *   setup   creates the push keys in web/.env.development.local
 *   sample  sends every alert of every local subscription now, with the current plans (add --dry-run to only print them)
 *   new     marks some plans of each new-event alert as just added; `npm run notify` then announces them by the normal rules
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { announcesNewEvents } from '../src/lib/alerts';
import { db } from '../src/lib/db';
import { notificationPreferencesSchema } from '../src/lib/notification-preferences';
import { samplePlan } from '../src/lib/push-planner';
import type { PushSubscriber } from '../src/lib/push-store';

const command=process.argv[2],dryRun=process.argv.includes('--dry-run'),settings=resolve(import.meta.dirname,'../.env.development.local');
function setup() {
  if(existsSync(settings)&&/^VAPID_PRIVATE_KEY=/m.test(readFileSync(settings,'utf8')))return console.log('The push keys already exist in web/.env.development.local');
  const {publicKey,privateKey}=generateVAPIDKeys();
  appendFileSync(settings,`APP_ORIGIN=http://localhost:3100\nVAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}\n`,{mode:0o600});
  console.log('Push keys created in web/.env.development.local. Restart `npm run dev` to use them.');
}
async function run() {
  // Everything here changes or reads subscriptions, so it works only with the development database.
  if(process.env.DATABASE_PATH&&!resolve(process.env.DATABASE_PATH).startsWith(resolve(import.meta.dirname,'..')+'/'))throw new Error('push:local works only with a database inside web/');
  const publicKey=process.env.VAPID_PUBLIC_KEY,privateKey=process.env.VAPID_PRIVATE_KEY;
  if(!dryRun&&(!publicKey||!privateKey))throw new Error('Run `npm run push:local setup` first');
  const subscribers=db().prepare('SELECT * FROM push_subscriptions').all() as PushSubscriber[];
  if(!subscribers.length)return console.log('No local subscriptions. Open http://localhost:3100/es, go to Avisos and activate them.');
  for(const subscriber of subscribers) {
    const {alerts,language}=notificationPreferencesSchema.parse(JSON.parse(subscriber.preferences));
    for(const alert of command==='new'?alerts.filter(announcesNewEvents):alerts) {
      const plan=samplePlan(alert,language);
      if(!plan){console.log(`${alert.id}: no plans match`);continue;}
      if(command==='new') {
        const ids=plan.announced!.slice(0,3),now=new Date().toISOString();
        for(const id of ids) {
          db().prepare('DELETE FROM push_announced WHERE subscription_id=? AND event_id=?').run(subscriber.id,id);
          db().prepare('UPDATE event_first_seen SET first_seen_at=? WHERE event_id=?').run(now,id);
        }
        console.log(`${alert.id} (${alert.timing}): ${ids.length} plans marked as new`);continue;
      }
      console.log(`${alert.id} (${alert.timing})\n  ${plan.payload.title}\n  ${plan.payload.body}\n  ${plan.payload.url.slice(0,120)}`);
      if(!dryRun)await sendNotification({endpoint:subscriber.endpoint,keys:{p256dh:subscriber.p256dh,auth:subscriber.auth}},JSON.stringify(plan.payload),{vapidDetails:{subject:'https://lacultureta.com',publicKey:publicKey!,privateKey:privateKey!},TTL:300,timeout:15000});
    }
  }
}
if(command==='setup')setup();
else if(command==='sample'||command==='new')run().catch(error=>{console.error(error.message);process.exitCode=1;});
else console.log('Use: npm run push:local setup | sample [--dry-run] | new');
