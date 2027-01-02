// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// What to do when a MIDI keyboard doesn't connect, for the browser in use.
import { h } from './ui.js?v=0.2.4';

const ua = navigator.userAgent, touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
export const browser = /iPhone|iPad|iPod/.test(ua) || touchMac ? 'ios' : /Firefox\//.test(ua) ? 'firefox' : /Edg\//.test(ua) ? 'edge' : /Chrome\//.test(ua) ? 'chrome' : /Safari\//.test(ua) ? 'safari' : 'other';
const byNumber = /^\d+(\.\d+){3}$/.test(location.hostname) || location.hostname.includes(':');
const steps = (...s) => h('ol', { class: 'steps' }, s.map(x => h('li', {}, x)));
const b = t => h('b', {}, t);

export const short = { asking: 'Asking for MIDI…', unsupported: 'No MIDI in this browser', denied: browser === 'firefox' ? 'Firefox hasn’t allowed MIDI' : 'MIDI is blocked', insecure: 'MIDI needs https', nodevice: 'No keyboard found' };

// → { title, body, again: offer to ask the browser once more }
export function midiHelp(state) {
  if (state === 'asking') return { title: 'Waiting for the browser', body: [h('p', {}, browser === 'firefox' ? 'If Firefox offers to add something, choose Continue and then Add. If it finds no keyboard it shows nothing and says no after about 10 seconds.' : 'If it asks whether this page may use your MIDI devices, choose Allow.')] };
  if (state === 'nodevice') return { title: 'MIDI is on, but there’s no keyboard yet', body: [steps('Switch the keyboard on.', 'Connect it by USB. Some cables only charge, so if nothing happens try another.', 'It connects by itself as soon as the computer sees it. If it doesn’t, close other music programs and reload this page.')] };
  if (state === 'insecure') return { title: 'MIDI needs the secure address', body: [h('p', {}, 'Browsers only allow MIDI on pages that start with https. ', h('a', { href: 'https://' + location.host + location.pathname }, 'Open the secure page'))] };
  if (state === 'unsupported') return { title: 'This browser can’t use MIDI', body: [
    h('p', {}, browser === 'ios' ? ['No ordinary browser on an iPhone or iPad can use MIDI. The free ', h('a', { href: 'https://midiweb.app/', target: '_blank', rel: 'noopener' }, 'MIDIWeb Browser'), ' app can.'] : browser === 'safari' ? 'Safari has no MIDI. Open this page in Chrome or Edge.' : 'Open this page in Chrome or Edge.'),
    h('p', {}, 'Or choose Acoustic piano above, and the app listens through the microphone. That works here.')] };
  if (state === 'denied' && browser === 'firefox') return byNumber
    ? { title: 'Firefox won’t allow MIDI at this address', body: [h('p', {}, 'Firefox never allows MIDI when the address is a number (', b(location.hostname), '). Open this page by the server’s name instead, or use Chrome or Edge.')] }
    : { title: 'Firefox hasn’t allowed MIDI yet', again: true, body: [
      h('p', {}, 'Firefox has no Allow button for MIDI. It offers a small add-on instead, and only if it can see your keyboard. Otherwise it says no without telling you.'),
      steps('Connect the keyboard and switch it on.', ['If Firefox was already open, ', b('quit Firefox completely'), ' and open it again. It only notices keyboards when it starts.'], ['Come back here and press ', b('Ask again'), '.'], ['When Firefox offers the add-on, choose ', b('Continue'), ', then ', b('Add'), '. You only do this once.']),
      h('p', {}, 'Still nothing? Use Chrome or Edge for this page. They simply ask, and you choose Allow.')] };
  if (state === 'denied') return { title: 'MIDI is blocked for this page', again: true, body: [
    h('p', {}, 'The browser was told no once, perhaps by closing its question, so it no longer asks. To change that:'),
    steps(['Click the small icon at the ', b('left end of the address bar'), '.'], [browser === 'edge' ? ['Choose ', b('Permissions for this site')] : ['Choose ', b('Site settings')], '.'], ['Find ', b('MIDI'), ' in the list and set it to ', b('Allow'), '.'], ['Come back to this page and press ', b('Ask again'), '. If it’s still blocked, reload the page.'])] };
  return null;
}
