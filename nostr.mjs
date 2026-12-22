export {generateSecretKey,getPublicKey,finalizeEvent,verifyEvent} from 'nostr-tools/pure'
import {bech32} from '@scure/base'
import {decrypt as unlock} from 'nostr-tools/nip49'
export {encrypt} from 'nostr-tools/nip49'
export function decrypt(locked,pass){
  if(typeof locked!=='string'||locked.length!==162) throw Error('Invalid backup')
  const bytes=bech32.fromWords(bech32.decode(locked,162).words)
  if(bytes[0]!==2||bytes[1]!==16) throw Error('Unsupported backup')
  return unlock(locked,pass)
}
export {SimplePool} from 'nostr-tools/pool'
