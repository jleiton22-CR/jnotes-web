// Qué hace J Notes con lo que escribes, en palabras llanas. Lo mismo que la sección de privacidad de la app de Apple, contado para Windows.
import { h, es as pair } from './ui.js';

const ORDER = ['en', 'es', 'de', 'fr', 'it', 'ja', 'ko', 'pt-BR', 'zh-Hans'];
const TEXT = {
  title: ['Privacy', 'Privacidad', 'Datenschutz', 'Confidentialité', 'Privacy', 'プライバシー', '개인정보 보호', 'Privacidade', '隐私'],
  none: ['JGL Apps does not collect your notes. There are no ads, no analytics and no tracking.',
    'JGL Apps no recoge tus notas. No hay anuncios, analíticas ni rastreo.',
    'JGL Apps sammelt deine Notizen nicht. Keine Werbung, keine Analysen, kein Tracking.',
    'JGL Apps ne collecte pas vos notes. Ni publicité, ni statistiques, ni suivi.',
    'JGL Apps non raccoglie le tue note. Niente pubblicità, analisi o tracciamento.',
    'JGL Apps はノートを収集しません。広告、分析、追跡はありません。',
    'JGL Apps는 노트를 수집하지 않습니다. 광고, 분석, 추적이 없습니다.',
    'A JGL Apps não coleta suas notas. Sem anúncios, análises ou rastreamento.',
    'JGL Apps 不收集你的笔记。没有广告、分析或追踪。'],
  device: ['On this device', 'En este dispositivo', 'Auf deinem Computer', 'Sur votre ordinateur', 'Sul tuo computer', 'このコンピュータ上', '컴퓨터에서', 'No seu computador', '在你的电脑上'],
  local: ["Your notes are stored in this browser or in the folder you choose. The assistant and in-app translation use Ollama on your computer. Camera and microphone are used only when you ask.","Tus notas se guardan en este navegador o en la carpeta que elijas. El asistente y la traducción dentro de la app usan Ollama en tu equipo. La cámara y el micrófono solo se usan cuando lo pides.","Deine Notizen liegen in diesem Browser oder im gewählten Ordner. Assistent und Übersetzung in der App nutzen Ollama auf deinem Computer. Kamera und Mikrofon werden nur auf Wunsch verwendet.","Vos notes sont conservées dans ce navigateur ou dans le dossier choisi. L’assistant et la traduction dans l’app utilisent Ollama sur votre ordinateur. Caméra et micro ne servent qu’à votre demande.","Le note restano in questo browser o nella cartella scelta. Assistente e traduzione nell’app usano Ollama sul tuo computer. Fotocamera e microfono si usano solo su richiesta.","ノートはこのブラウザか、選んだフォルダに保存されます。アシスタントとアプリ内翻訳は、お使いのコンピュータ上のOllamaを使います。カメラとマイクは指示した時だけ使います。","노트는 이 브라우저나 선택한 폴더에 저장됩니다. 도우미와 앱 내 번역은 컴퓨터의 Ollama를 사용합니다. 카메라와 마이크는 요청할 때만 사용합니다.","Suas notas ficam neste navegador ou na pasta que você escolher. O assistente e a tradução no app usam o Ollama no seu computador. Câmera e microfone só são usados quando você pede.","笔记保存在本浏览器或你选择的文件夹中。助手和应用内翻译使用你电脑上的 Ollama。只有在你要求时才使用摄像头和麦克风。"],
  leaves: ['What leaves your computer, only if you use it', 'Lo que sale de tu equipo, solo si lo usas', 'Was den Computer verlässt, nur wenn du es nutzt', 'Ce qui quitte l’ordinateur, seulement si vous l’utilisez', 'Cosa esce dal computer, solo se lo usi', '使った場合にのみ外部に送られるもの', '사용할 때만 컴퓨터를 벗어나는 것', 'O que sai do computador, só se você usar', '仅在使用时离开本机的内容'],
  out: ['A sync folder (iCloud, Google Drive, OneDrive) belongs to that service, and its files are not end-to-end encrypted. “Open on the Web” sends the text to Google Translate. The optional account sends your sign-in details to the sign-in service.',
    'Una carpeta de sincronización (iCloud, Google Drive, OneDrive) pertenece a ese servicio y sus archivos no van cifrados de extremo a extremo. «Abrir en la web» envía el texto a Google Traductor. La cuenta opcional envía tus datos de acceso al servicio de inicio de sesión.',
    'Ein Sync-Ordner (iCloud, Google Drive, OneDrive) gehört zu diesem Dienst; seine Dateien sind nicht Ende-zu-Ende-verschlüsselt. „Im Web öffnen“ sendet den Text an Google Übersetzer. Das optionale Konto sendet Anmeldedaten an den Anmeldedienst.',
    'Un dossier de synchronisation (iCloud, Google Drive, OneDrive) appartient à ce service et ses fichiers ne sont pas chiffrés de bout en bout. « Ouvrir sur le Web » envoie le texte à Google Traduction. Le compte facultatif envoie vos identifiants au service de connexion.',
    'Una cartella di sincronizzazione (iCloud, Google Drive, OneDrive) appartiene a quel servizio e i file non sono cifrati end-to-end. «Apri sul Web» invia il testo a Google Traduttore. L’account facoltativo invia i dati di accesso al servizio di autenticazione.',
    '同期フォルダ（iCloud、Google Drive、OneDrive）はそのサービスのもので、ファイルはエンドツーエンド暗号化されません。「Webで開く」はテキストをGoogle翻訳に送ります。任意のアカウントはサインイン情報を認証サービスに送ります。',
    '동기화 폴더(iCloud, Google Drive, OneDrive)는 해당 서비스의 것이며 파일은 종단 간 암호화되지 않습니다. ‘웹에서 열기’는 텍스트를 Google 번역에 보냅니다. 선택 계정은 로그인 정보를 로그인 서비스에 보냅니다.',
    'Uma pasta de sincronização (iCloud, Google Drive, OneDrive) pertence a esse serviço e os arquivos não têm criptografia de ponta a ponta. “Abrir na Web” envia o texto ao Google Tradutor. A conta opcional envia seus dados de acesso ao serviço de login.',
    '同步文件夹（iCloud、Google Drive、OneDrive）属于相应服务，其中的文件没有端到端加密。“在网页中打开”会把文本发送给 Google 翻译。可选账户会把登录信息发送给登录服务。'],
  choices: ['Your choices', 'Tus opciones', 'Deine Wahlmöglichkeiten', 'Vos choix', 'Le tue scelte', '選択肢', '선택 사항', 'Suas escolhas', '你的选择'],
  remove: ['Deleting a note removes it after it leaves Recently Deleted. Copies in a sync folder are managed in that service.',
    'Al eliminar una nota desaparece cuando sale de Eliminados recientemente. Las copias en una carpeta de sincronización se gestionan en ese servicio.',
    'Gelöschte Notizen verschwinden, wenn sie „Zuletzt gelöscht“ verlassen. Kopien in einem Sync-Ordner verwaltest du beim Dienst.',
    'Une note supprimée disparaît quand elle quitte « Supprimées récemment ». Les copies d’un dossier synchronisé se gèrent dans ce service.',
    'Una nota eliminata scompare quando esce da «Eliminati di recente». Le copie nelle cartelle sincronizzate si gestiscono nel servizio.',
    '削除したノートは「最近削除した項目」から消えると削除されます。同期フォルダのコピーはそのサービスで管理します。',
    '삭제한 노트는 ‘최근 삭제된 항목’에서 빠지면 제거됩니다. 동기화 폴더의 사본은 해당 서비스에서 관리합니다.',
    'Uma nota apagada some quando sai de “Apagadas recentemente”. Cópias em pasta sincronizada são geridas no serviço.',
    '删除的笔记在离开“最近删除”后移除。同步文件夹中的副本在相应服务中管理。'],
};

export function privacySection() {
  const at = ORDER.indexOf(document.documentElement.lang);
  const say = key => (at < 0 ? pair(TEXT[key][1], TEXT[key][0]) : TEXT[key][at]);
  return h('details', { class: 'privacy' }, h('summary', null, say('title')), h('p', null, say('none')),
    h('h4', null, say('device')), h('p', null, say('local')),
    h('h4', null, say('leaves')), h('p', null, say('out')),
    h('h4', null, say('choices')), h('p', null, say('remove')),
    h('p', null, h('button', { class: 'link', onclick: () => jn.openExternal('mailto:jglapps.cr@outlook.com') }, 'jglapps.cr@outlook.com')));
}
