import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contactQR,vcard,googleReview} from '../max-only/max-contact.js';

test('contact card only contains selected fields, escapes delimiters and resists newline injection',()=>{
  const text=vcard({name:'Δοκιμή; Α',trade:'Γραμμή\r\nTEL:123',email:'demo@example.test'});
  assert.ok(text.includes('Δοκιμή\\; Α'));
  assert.doesNotMatch(text,/\nTEL:/);
  assert.match(text,/EMAIL;TYPE=WORK:demo@example.test/);
  assert.ok(contactQR(text).getModuleCount()>21);
  assert.match(vcard({name:'Α',phone:'+301234567890'}),/TEL;TYPE=WORK:\+301234567890/);
});
test('review preview only accepts supported HTTPS review links',()=>{
  for(const s of ['https://g.page/r/sample/review','https://search.google.com/local/writereview?placeid=x'])
    assert.equal(googleReview(s),s);
  for(const s of ['http://g.page/r/example/review','https://g.page.evil.test/r/x/review','https://a@g.page/r/a/review','https://g.page/','data:text/plain,foo'])
    assert.equal(googleReview(s),'');
});
