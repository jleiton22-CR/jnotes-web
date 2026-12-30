// Lo que dice una tarjeta de visita, ordenado desde los renglones leídos (como BusinessCard en Apple).
const COMPANY = ['inc', 'llc', 'ltd', 's.a', 's.a.', 'corp', 'gmbh', 'group', 'grupo', 'company', 'srl', 's.r.l'];
const ROLE = ['manager', 'director', 'gerente', 'engineer', 'ingeniero', 'president', 'presidente', 'ceo', 'cto',
  'founder', 'fundador', 'consultant', 'consultor', 'sales', 'ventas', 'designer', 'analyst', 'lead'];
const words = line => line.toLowerCase().split(/[ ,/|-]+/).filter(Boolean);

export function businessCard(lines) {
  const card = { name: '', company: '', role: '', phones: [], emails: [], websites: [], address: '' }, rest = [];
  for (const line of lines.map(x => x.trim()).filter(Boolean)) {
    const emails = line.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? [];
    const without = emails.reduce((text, e) => text.replace(e, ' '), line);
    const websites = without.match(/\b(https?:\/\/\S+|www\.\S+|[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|net|org|io|app|co|cr|mx|es|dev)(\/\S*)?)\b/gi) ?? [];
    const phones = (without.match(/\+?\(?\d[\d\s().-]{5,}\d/g) ?? []).filter(x => x.replace(/\D/g, '').length >= 7);
    card.emails.push(...emails); card.websites.push(...websites); card.phones.push(...phones.map(x => x.trim()));
    const street = /\b(street|st\.|avenue|ave\.?|road|rd\.|boulevard|blvd|suite|calle|avenida|av\.|piso|oficina)(?=\W|$)/i.test(line);
    if (street) card.address = line;
    else if (!emails.length && !websites.length && !phones.length) rest.push(line);
  }
  const take = test => { const i = rest.findIndex(test); return i < 0 ? '' : rest.splice(i, 1)[0]; };
  card.role = take(l => words(l).some(w => ROLE.includes(w)));
  card.company = take(l => words(l).some(w => COMPANY.includes(w) || COMPANY.includes(w.replace(/^\.+|\.+$/g, ''))));
  card.name = take(l => words(l).length >= 2 && words(l).length <= 4 && !/\d/.test(l)) || (rest.shift() ?? '');
  if (!card.company) card.company = rest.shift() ?? '';
  return card;
}

export const isEmptyCard = card => !card.name && !card.phones.length && !card.emails.length;

/** Una ficha que abren Contactos y Outlook. */
export function vcard(card) {
  const safe = value => value.replaceAll('\\', '\\\\').replaceAll(';', '\\;').replaceAll(',', '\\,').replaceAll('\n', ' ');
  const parts = card.name.split(' ').filter(Boolean), family = parts.length > 1 ? parts.pop() : '';
  return ['BEGIN:VCARD', 'VERSION:3.0', `N:${safe(family)};${safe(parts.join(' '))};;;`, `FN:${safe(card.name)}`,
    card.company && `ORG:${safe(card.company)}`, card.role && `TITLE:${safe(card.role)}`,
    ...card.phones.map(x => `TEL;TYPE=WORK:${safe(x)}`), ...card.emails.map(x => `EMAIL;TYPE=WORK:${safe(x)}`),
    ...card.websites.map(x => `URL:${safe(x)}`), card.address && `ADR;TYPE=WORK:;;${safe(card.address)};;;;`, 'END:VCARD'].filter(Boolean).join('\r\n') + '\r\n';
}
