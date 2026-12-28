// Las plantillas de hoja y pizarra y las portadas de serie, como Bundled.swift y CoverDesigns.swift.
import { es, t } from './ui.js';

const days = () => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(document.documentElement.lang, { weekday: 'long' }));

export const templateName = id => { const [, spanish, english] = TEMPLATES.find(x => x[0] === id); return spanish ? es(spanish, english) : t(english); };

export const TEMPLATES = [
  // Las diez nuevas van primero, como en el Mac; sus nombres están en los textos del Mac.
  ['organStudy', null, 'Organ Study'], ['boneStudy', null, 'Skeleton Study'], ['physiology', null, 'Physiology Notes'], ['notebookIndex', null, 'Notebook Index'], ['studySession', null, 'Study Session'],
  ['yearHabits', null, '365-Day Tracker'], ['mindMap', null, 'Mind Map'], ['dayPlanner', null, 'Day Planner'], ['brainDump', null, 'Brain Dump'], ['monthPlanner', null, 'Month Planner'],
  ['cornell', 'Cornell', 'Cornell Notes'], ['meeting', 'Reunión', 'Meeting Notes'], ['week', 'Plan semanal', 'Weekly Plan'], ['todo', 'Lista de tareas', 'To-Do List'], ['habits', 'Hábitos', 'Habit Tracker'], ['music', 'Pentagrama', 'Music Staff'],
  ['swot', 'FODA', 'SWOT Analysis'], ['daily', 'Resumen diario', 'Daily Summary'], ['evaluation', 'Evaluación', 'Evaluation'], ['launch', 'Lanzamiento', 'Launch Plan'],
  ['brainstorm', 'Lluvia de ideas', 'Brainstorming'], ['crazyEights', 'Crazy 8s', 'Crazy 8s'], ['poster', 'Cartel de la idea', 'Idea Poster'], ['spiderMap', 'Mapa araña', 'Spider Map'],
  ['standup', 'Reunión diaria', 'Daily Standup'], ['icebreaker', 'Rompehielos', 'Icebreaker'], ['retrospective', 'Retrospectiva', 'Retrospective'], ['teamMeeting', 'Reunión de equipo', 'Team Meeting'], ['projectPlan', 'Plan de proyecto', 'Project Plan'],
  ['venn', 'Diagrama de Venn', 'Venn Diagram'], ['venn3', 'Venn triple', 'Triple Venn Diagram'], ['conceptMap', 'Mapa conceptual', 'Concept Map'], ['kwl', 'Lo que sé y aprendí', 'What I Know and Learned'], ['studyBoard', 'Tablero de estudio', 'Study Board'],
];
export const BOARDS = TEMPLATES.slice(20).map(x => x[0]);

/** La plantilla como PNG sin fondo (800×1100 puntos), para que se lea en papel claro y oscuro. */
export async function templateFile(id) {
  const name = templateName(id);
  const canvas = new OffscreenCanvas(1600, 2200), g = canvas.getContext('2d');
  g.scale(2, 2);
  const ink = 'rgb(140,140,140)', faint = 'rgba(140,140,140,0.5)';
  const line = (x1, y1, x2, y2, color = faint, width = 1) => { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  const rule = (y, from = 40, to = 760) => line(from, y, to, y);
  const box = (x, y, w, ht) => { g.strokeStyle = ink; g.lineWidth = 1; g.beginPath(); g.roundRect(x, y, w, ht, 4); g.stroke(); };
  const text = (s, x, y, size = 17, width = 700) => { g.fillStyle = ink; g.font = `600 ${size}px system-ui, "Segoe UI"`; g.textBaseline = 'top'; g.fillText(s, x, y, width); };
  const circle = (x, y, r) => { g.strokeStyle = ink; g.lineWidth = 1; g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.stroke(); };
  const blocks = list => { let y = 100; for (const [title, rows] of list) { text(title, 40, y); y += 26; for (let i = 0; i < rows; i++) rule(y += 35); y += 28; } };
  /** Cajas con rótulo, en fracciones de la hoja bajo el título. */
  const panels = list => { for (const [title, x, y, w, ht] of list) { const r = [46 + x * 720, 106 + y * 960, w * 720 - 12, ht * 960 - 12]; box(...r); if (title) text(title, r[0] + 10, r[1] + 8, 17, r[2] - 20); } };
  text(name, 40, 30, 28);
  line(40, 80, 760, 80, ink, 2);
  // Ayudas de las diez plantillas del Mac (Bundled.swift): mismas medidas.
  const tints = ['#007aff', '#34c759', '#ff9500', '#ff2d55', '#af52de', '#30b0c7'];
  const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');
  const band = (title, x, y, w, ht, tint) => {
    g.beginPath(); g.roundRect(x, y, w, ht, 8); g.fillStyle = alpha(tint, 0.12); g.fill(); g.strokeStyle = alpha(tint, 0.8); g.lineWidth = 1; g.stroke();
    if (title) text(title, x + 12, y + 8, 17, w - 24);
  };
  const stroked = (draw, color = ink, width = 1.5) => { g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); draw(); g.stroke(); };
  const oval = (x, y, w, ht) => stroked(() => g.ellipse(x, y, w / 2, ht / 2, 0, 0, 2 * Math.PI));
  const limb = (points, width, color = ink) => stroked(() => points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))), color, width);
  const soft = 'rgba(140,140,140,0.15)';
  /** Rótulos en blanco a los dos lados, cada uno con su línea hacia un punto de la figura. */
  const labels = points => points.forEach(([px, py], i) => {
    const left = i % 2 === 0, y = 150 + Math.floor(i / 2) * 120;
    line(left ? 40 : 590, y, left ? 210 : 760, y, ink);
    line(left ? 210 : 590, y, px, py, alpha(tints[0], 0.7));
    g.fillStyle = tints[0]; g.beginPath(); g.arc(px, py, 4, 0, 2 * Math.PI); g.fill();
  });
  const notes = (title, from) => { text(title, 40, from); for (let y = from + 60; y <= 1070; y += 36) rule(y); };
  const lang = document.documentElement.lang;
  switch (id) {
    case 'organStudy':
      oval(400, 160, 74, 90);
      stroked(() => g.roundRect(320, 220, 160, 290, 50));
      limb([[330, 250], [270, 380], [262, 500]], 26, soft); limb([[470, 250], [530, 380], [538, 500]], 26, soft);
      limb([[360, 510], [352, 640], [350, 740]], 36, soft); limb([[440, 510], [448, 640], [450, 740]], 36, soft);
      for (const o of [[365, 300, 52, 90], [435, 300, 52, 90], [412, 316, 30, 34], [370, 375, 66, 36], [432, 388, 40, 46], [400, 445, 100, 62]]) oval(...o);
      labels([[400, 150], [435, 275], [365, 285], [412, 316], [370, 375], [432, 388], [390, 440], [425, 470]]);
      notes(t('Function'), 770);
      break;
    case 'boneStudy':
      oval(400, 155, 70, 84); oval(386, 150, 14, 14); oval(414, 150, 14, 14);
      for (let y = 205; y <= 470; y += 17) stroked(() => g.roundRect(392, y, 16, 12, 3));
      for (let row = 0; row < 6; row++) {
        const y = 250 + row * 24, half = 62 - Math.abs(row - 2) * 7;
        for (const side of [-1, 1]) stroked(() => { g.moveTo(400 + side * 8, y); g.quadraticCurveTo(400 + side * half * 1.4, y - 8, 400 + side * half * 0.6, y + 24); });
      }
      for (const side of [-1, 1]) {
        const at = (dx, y) => [400 + side * dx, y];
        limb([at(10, 228), at(78, 238)], 6); limb([at(80, 246), at(112, 355)], 9); limb([at(114, 370), at(134, 470)], 6);
        oval(400 + side * 140, 492, 22, 34); oval(400 + side * 30, 492, 52, 44);
        limb([at(34, 522), at(46, 625)], 10); oval(400 + side * 47, 640, 20, 20);
        limb([at(47, 656), at(50, 735)], 7); oval(400 + side * 58, 750, 38, 16);
      }
      labels([[400, 120], [478, 238], [340, 270], [512, 355], [400, 420], [534, 470], [354, 625], [450, 690]]);
      notes(t('Function'), 790);
      break;
    case 'physiology':
      band(t('System'), 40, 100, 720, 70, tints[5]);
      ['Stimulus', 'Process', 'Response'].forEach((title, i) => {
        const x = 40 + i * 250;
        band(t(title), x, 195, 220, 220, tints[i]);
        if (i < 2) limb([[x + 226, 305], [x + 236, 305], [x + 230, 298], [x + 236, 305], [x + 230, 312]], 2);
      });
      band(t('Regulation'), 40, 440, 350, 200, tints[4]); band(t('When it fails'), 410, 440, 350, 200, tints[3]);
      notes(t('Notes'), 670);
      break;
    case 'notebookIndex':
      text(t('Page'), 660, 96, 17, 90);
      for (let i = 0; i < 20; i++) {
        const y = 150 + i * 46;
        text(String(i + 1), 44, y - 24, 14, 30);
        rule(y, 84, 640); rule(y, 660);
        g.fillStyle = alpha(tints[Math.floor(i / 4) % tints.length], 0.8); g.beginPath(); g.roundRect(768, y - 30, 14, 34, 3); g.fill();
      }
      break;
    case 'studySession':
      band(t('Subject'), 40, 100, 460, 70, tints[1]); band(t('Date'), 520, 100, 240, 70, tints[1]); band(t('Goal'), 40, 190, 720, 90, tints[0]);
      for (let y = 330; y <= 780; y += 36) rule(y);
      line(560, 300, 560, 800, ink);
      text(t('Key terms'), 575, 294, 15, 180);
      band(t('Questions'), 40, 830, 350, 240, tints[2]); band(t('Summary'), 410, 830, 350, 240, tints[4]);
      break;
    case 'yearHabits': {
      text(t('Habit'), 40, 100);
      rule(135, 120, 760);
      const year = new Date().getFullYear();
      for (let month = 0; month < 12; month++) {
        const x = 70 + month * 58, name = new Date(year, month, 1).toLocaleDateString(lang, { month: 'short' });
        text(name.charAt(0).toUpperCase() + name.slice(1), x, 160, 13, 56);
        for (let day = 0; day < new Date(year, month + 1, 0).getDate(); day++) stroked(() => g.roundRect(x + 4, 190 + day * 28, 22, 22, 4), alpha(tints[month % tints.length], 0.6));
      }
      for (let day = 1; day <= 31; day++) text(String(day), 40, 192 + (day - 1) * 28, 11, 26);
      break;
    }
    case 'mindMap':
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 2 * Math.PI - Math.PI / 3, x = 400 + Math.cos(a) * 250, y = 570 + Math.sin(a) * 370, tint = tints[i];
        stroked(() => { g.moveTo(400 + Math.cos(a) * 92, 570 + Math.sin(a) * 42); g.quadraticCurveTo(400 + Math.cos(a) * 190, 570 + Math.sin(a) * 80, x, y); }, alpha(tint, 0.6), 5);
        for (const turn of [-0.7, 0.7]) line(x + Math.cos(a + turn) * 46, y + Math.sin(a + turn) * 30, x + Math.cos(a + turn) * 100, y + Math.sin(a + turn) * 100, alpha(tint, 0.7), 2);
        band('', x - 70, y - 28, 140, 56, tint);
      }
      band(t('Topic'), 310, 530, 180, 80, tints[0]);
      break;
    case 'dayPlanner':
      text(t('Date'), 40, 100);
      rule(135, 110, 380);
      band(t('Top three'), 420, 160, 340, 190, tints[3]); band(t('To-Do List'), 420, 370, 340, 420, tints[0]);
      for (let i = 0; i < 8; i++) { box(436, 420 + i * 44, 20, 20); rule(440 + i * 44, 470, 745); }
      band(t('Notes'), 420, 810, 340, 260, tints[1]);
      for (let i = 0; i <= 16; i++) {
        const y = 190 + i * 52;
        text(new Date(2024, 0, 1, 6 + i).toLocaleTimeString(lang, { hour: 'numeric' }), 40, y - 24, 13, 70);
        rule(y, 40, 390);
      }
      break;
    case 'brainDump':
      text(t('Empty your head, then sort it.'), 40, 92, 14);
      g.fillStyle = faint;
      for (let y = 140; y <= 640; y += 34) for (let x = 48; x <= 752; x += 32) g.fillRect(x, y, 2, 2);
      ['Do today', 'Plan', 'Hand over', 'Let go'].forEach((title, i) => band(t(title), 40 + (i % 2) * 370, 670 + Math.floor(i / 2) * 205, 350, 190, tints[[3, 0, 2, 5][i]]));
      break;
    case 'monthPlanner': {
      text(t('Month'), 40, 100);
      rule(135, 130, 420);
      // Como en el calendario de la región: en inglés de EE. UU. empieza en domingo.
      const first = (new Intl.Locale(navigator.language).weekInfo?.firstDay ?? 1) % 7;
      for (let i = 0; i < 7; i++) text(new Date(2023, 0, 1 + ((first + i) % 7)).toLocaleDateString(lang, { weekday: 'narrow' }), 46 + i * 103, 160, 15, 90);
      for (let row = 0; row < 6; row++) for (let col = 0; col < 7; col++) box(40 + col * 103, 195 + row * 110, 101, 108);
      band(t('Goals'), 40, 875, 350, 195, tints[1]); band(t('Notes'), 410, 875, 350, 195, tints[4]);
      break;
    }
    case 'brainstorm': panels([[es('Pregunta', 'Question'), 0, 0, 1, 0.14], ['Ideas', 0, 0.14, 0.34, 0.6], ['Ideas', 0.34, 0.14, 0.33, 0.6], ['Ideas', 0.67, 0.14, 0.33, 0.6], [es('Las tres mejores', 'Best three'), 0, 0.74, 1, 0.26]]); break;
    case 'crazyEights': panels(Array.from({ length: 8 }, (_, i) => [String(i + 1), (i % 2) * 0.5, Math.floor(i / 2) * 0.25, 0.5, 0.25])); break;
    case 'poster': panels([[es('Nombre de la idea', 'Name of the idea'), 0, 0, 1, 0.12], [es('Boceto', 'Sketch'), 0, 0.12, 1, 0.46], [es('Problema', 'Problem'), 0, 0.58, 0.5, 0.21], [es('Solución', 'Solution'), 0.5, 0.58, 0.5, 0.21], [es('Por qué importa', 'Why it matters'), 0, 0.79, 1, 0.21]]); break;
    case 'spiderMap':
      for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * Math.PI - Math.PI / 2, x = 400 + Math.cos(a) * 290, y = 580 + Math.sin(a) * 380; line(400, 580, x, y); circle(x, y, 62); }
      circle(400, 580, 81); text(es('Tema', 'Topic'), 360, 570, 17, 90); break;
    case 'conceptMap': {
      const c = es('Ejemplo', 'Example');
      panels([[es('Concepto', 'Concept'), 0.33, 0, 0.34, 0.14], ['Idea', 0, 0.34, 0.3, 0.14], ['Idea', 0.35, 0.34, 0.3, 0.14], ['Idea', 0.7, 0.34, 0.3, 0.14], [c, 0, 0.68, 0.3, 0.14], [c, 0.35, 0.68, 0.3, 0.14], [c, 0.7, 0.68, 0.3, 0.14]]);
      for (const x of [148, 400, 652]) { line(400, 228, x, 432, ink); line(x, 554, x, 758, ink); }
      break;
    }
    case 'standup':
      panels([[es('Nombre', 'Name'), 0, 0, 0.25, 0.1], [es('Ayer', 'Yesterday'), 0.25, 0, 0.25, 0.1], [es('Hoy', 'Today'), 0.5, 0, 0.25, 0.1], [es('Bloqueos', 'Blockers'), 0.75, 0, 0.25, 0.1]]);
      panels(Array.from({ length: 20 }, (_, i) => ['', (i % 4) * 0.25, 0.1 + Math.floor(i / 4) * 0.18, 0.25, 0.18])); break;
    case 'icebreaker': panels([[es('Nombre', 'Name'), 0, 0, 1, 0.12], [es('Un dato curioso', 'A fun fact'), 0, 0.12, 0.5, 0.44], [es('Se me da bien', 'I am good at'), 0.5, 0.12, 0.5, 0.44], [es('Quiero aprender', 'I want to learn'), 0, 0.56, 0.5, 0.44], [es('Mi cosa favorita', 'My favorite thing'), 0.5, 0.56, 0.5, 0.44]]); break;
    case 'retrospective': panels([[es('Salió bien', 'Went well'), 0, 0, 0.34, 0.7], [es('A mejorar', 'To improve'), 0.34, 0, 0.33, 0.7], ['Ideas', 0.67, 0, 0.33, 0.7], [es('Siguientes pasos', 'Next steps'), 0, 0.7, 1, 0.3]]); break;
    case 'teamMeeting': panels([[es('Fecha', 'Date'), 0, 0, 0.4, 0.1], [es('Asistentes', 'Attendees'), 0.4, 0, 0.6, 0.1], [es('Orden del día', 'Agenda'), 0, 0.1, 1, 0.24], [es('Decisiones', 'Decisions'), 0, 0.34, 1, 0.36], [es('Quién hace qué', 'Who does what'), 0, 0.7, 1, 0.3]]); break;
    case 'projectPlan': panels([[es('Objetivo', 'Goal'), 0, 0, 1, 0.14], [es('Alcance', 'Scope'), 0, 0.14, 0.5, 0.2], [es('Riesgos', 'Risks'), 0.5, 0.14, 0.5, 0.2], [es('Hitos', 'Milestones'), 0, 0.34, 1, 0.34], [es('Quién hace qué', 'Who does what'), 0, 0.68, 0.6, 0.32], [es('Presupuesto', 'Budget'), 0.6, 0.68, 0.4, 0.32]]); break;
    case 'venn': circle(300, 540, 240); circle(500, 540, 240); text(es('Ambos', 'Both'), 370, 530, 17, 90); break;
    case 'venn3': circle(300, 460, 220); circle(500, 460, 220); circle(400, 640, 220); break;
    case 'kwl': panels([[es('Lo que sé', 'What I know'), 0, 0, 0.34, 1], [es('Lo que quiero saber', 'What I want to know'), 0.34, 0, 0.33, 1], [es('Lo que aprendí', 'What I learned'), 0.67, 0, 0.33, 1]]); break;
    case 'studyBoard': panels([[es('Tema', 'Topic'), 0, 0, 1, 0.1], [es('Ideas clave', 'Key ideas'), 0, 0.1, 0.6, 0.45], [es('Palabras a recordar', 'Words to remember'), 0.6, 0.1, 0.4, 0.45], [es('Preguntas', 'Questions'), 0, 0.55, 0.6, 0.25], [es('Fechas de repaso', 'Review dates'), 0.6, 0.55, 0.4, 0.25], [es('Resumen', 'Summary'), 0, 0.8, 1, 0.2]]); break;
    case 'swot':
      line(400, 100, 400, 1060, ink, 2); line(40, 580, 760, 580, ink, 2);
      for (const [title, x, y] of [[es('Fortalezas', 'Strengths'), 40, 100], [es('Debilidades', 'Weaknesses'), 420, 100], [es('Oportunidades', 'Opportunities'), 40, 600], [es('Amenazas', 'Threats'), 420, 600]]) {
        text(title, x, y, 20, 340);
        for (let row = 1; row <= 11; row++) rule(y + 30 + row * 36, x, x + 340);
      }
      break;
    case 'daily': blocks([[es('Lo más importante de hoy', 'Most important today'), 3], [es('Lo que se hizo', 'What got done'), 7], [es('Lo que queda', 'What is still pending'), 5], [es('Para mañana', 'For tomorrow'), 4]]); break;
    case 'evaluation':
      text(es('Criterio', 'Criterion'), 40, 100, 17, 300);
      for (let s = 1; s <= 5; s++) text(String(s), 515 + (s - 1) * 52, 100, 17, 40);
      for (let row = 0; row < 10; row++) { const y = 160 + row * 56; rule(y, 40, 480); for (let s = 0; s < 5; s++) box(508 + s * 52, y - 24, 24, 24); }
      text(es('Comentarios', 'Comments'), 40, 750);
      for (let y = 810; y <= 1055; y += 35) rule(y);
      break;
    case 'launch': blocks([[es('Objetivo', 'Goal'), 2], [es('Público', 'Audience'), 2], [es('Mensajes clave', 'Key messages'), 3], [es('Antes de lanzar', 'Before launch'), 5], [es('Día del lanzamiento', 'Launch day'), 3], [es('Medidas de éxito', 'Measures of success'), 3]]); break;
    case 'cornell':
      text(es('Claves', 'Cues'), 40, 92, 17, 180); text(es('Notas', 'Notes'), 250, 92, 17, 400);
      for (let y = 150; y <= 850; y += 35) rule(y, 250);
      line(232, 80, 232, 880, ink); line(40, 880, 760, 880, ink, 2); text(es('Resumen', 'Summary'), 40, 892);
      for (let y = 950; y <= 1055; y += 35) rule(y);
      break;
    case 'meeting': {
      text(es('Fecha', 'Date'), 40, 100); rule(135, 40, 380); text(es('Asistentes', 'Attendees'), 420, 100); rule(135, 420);
      let y = 170;
      for (const [title, rows] of [[es('Orden del día', 'Agenda'), 5], [es('Notas', 'Notes'), 10], [es('Siguientes pasos', 'Next steps'), 6]]) { text(title, 40, y); y += 30; for (let i = 0; i < rows; i++) rule(y += 35); y += 30; }
      break;
    }
    case 'week':
      days().forEach((day, i) => { const y = 100 + i * 130; text(day[0].toUpperCase() + day.slice(1), 40, y); rule(y + 65); rule(y + 100); line(40, y + 125, 760, y + 125, ink); });
      text(es('Notas', 'Notes'), 40, 1020); break;
    case 'todo': for (let y = 130; y <= 1050; y += 46) { box(44, y - 24, 22, 22); rule(y, 84); } break;
    case 'habits':
      text(es('Hábito', 'Habit'), 40, 100);
      for (let d = 1; d <= 31; d++) text(String(d), 230 + (d - 1) * 17, 108, 8, 17);
      for (let row = 0; row <= 18; row++) line(40, 130 + row * 48, 757, 130 + row * 48);
      for (let d = 0; d <= 31; d++) line(230 + d * 17, 130, 230 + d * 17, 994);
      break;
    case 'music': for (let staff = 0; staff < 8; staff++) for (let row = 0; row < 5; row++) line(40, 140 + staff * 120 + row * 13, 760, 140 + staff * 120 + row * 13, ink); break;
  }
  return { name: name + '.png', data: new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()) };
}

export const COVERS = [['solid', 'Lisa', 'Solid'], ['band', 'Sencilla', 'Simple'], ['stripes', 'A rayas', 'Striped'], ['dots', 'Puntos', 'Dotted'], ['triangles', 'Geométrica', 'Geometric'],
  ['framed', 'Con marco', 'Framed'], ['bright', 'Viva', 'Bright'], ['confetti', 'Celebración', 'Celebration'], ['kraft', 'Kraft', 'Kraft'], ['mono', 'Blanco y negro', 'Black and White']];

export async function coverImage(id, color) {
  const canvas = new OffscreenCanvas(600, 780), g = canvas.getContext('2d');
  g.scale(2, 2);
  const base = '#' + (color ?? '3B82F6'), light = 'rgba(255,255,255,0.35)';
  const fill = (c, x, y, w, ht) => { g.fillStyle = c; g.fillRect(x, y, w, ht); };
  const dot = (c, x, y, d) => { g.fillStyle = c; g.beginPath(); g.ellipse(x + d / 2, y + d / 2, d / 2, d / 2, 0, 0, 2 * Math.PI); g.fill(); };
  fill(base, 0, 0, 300, 390);
  if (id === 'band') fill('#fff', 0, 90, 300, 70);
  if (id === 'stripes') for (let x = 0; x < 300; x += 40) fill(light, x, 0, 16, 390);
  if (id === 'dots') for (let y = 20; y < 390; y += 44) for (let x = 20; x < 300; x += 44) dot(light, x, y, 16);
  if (id === 'triangles') for (let row = 0; row < 7; row++) for (let col = 0; col < 6; col++) {
    if ((row + col) % 2) continue;
    const x = col * 50, y = row * 60;
    g.fillStyle = light; g.beginPath(); g.moveTo(x, y + 60); g.lineTo(x + 25, y); g.lineTo(x + 50, y + 60); g.fill();
  }
  if (id === 'framed') { g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(24, 24, 252, 342); }
  if (id === 'bright') { const grad = g.createLinearGradient(0, 0, 300, 390); [base, '#ff2d55', '#ffcc00'].forEach((c, i) => grad.addColorStop(i / 2, c)); g.fillStyle = grad; g.fillRect(0, 0, 300, 390); }
  if (id === 'confetti') for (let i = 0; i < 90; i++) dot(['#ffcc00', '#ff2d55', '#30b0c7', '#fff'][i % 4], (i * 137) % 290, (i * 89) % 380, 9);
  if (id === 'kraft') { fill('rgb(181,143,99)', 0, 0, 300, 390); fill('rgba(0,0,0,0.12)', 0, 0, 34, 390); }
  if (id === 'mono') { fill('#000', 0, 0, 300, 390); fill('#fff', 0, 195, 300, 195); }
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
}
