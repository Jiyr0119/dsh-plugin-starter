/**
 * Dictionaries for the eight locale ids DSH ships (zh + en + ja/es/fr/de/ru/pt).
 *
 * Two rules, both encoded in `test/locales.test.ts`:
 * - every locale carries exactly the same key set (no raw keys leaking into the UI);
 * - a third-party plugin registers only its own namespace, never a built-in id.
 *
 * `zh` is the reference dictionary: new keys are added there first.
 */
export const LOCALE_IDS = ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'] as const

/** One dictionary: key → localized string. */
export type Dict = Record<string, string>

const zh: Dict = {
  'tab.title': '起步模板',
  'guide.title': '插件起步模板',
  'guide.description': '一个最小可用的原生 DSH 插件:右侧栏面板 + Remote 调用。',
  'panel.heading': '插件起步模板',
  'panel.subtitle': '这个面板来自真实组件;点击按钮会通过 Typert Remote 调用 Host 半区。',
  'panel.nameLabel': '称呼',
  'panel.namePlaceholder': '留空则问候世界',
  'panel.greet': '问候',
  'panel.loading': '调用中…',
  'panel.hint': '还没有调用结果。',
  'panel.atLabel': 'Host 时间',
  'panel.error': '调用失败:',
  'command.label': '打开起步模板',
  'command.description': '在右侧栏打开插件起步模板面板。',
}

const en: Dict = {
  'tab.title': 'Starter',
  'guide.title': 'Plugin Starter',
  'guide.description': 'A minimal native DSH plugin: a right-sidebar panel plus one Remote call.',
  'panel.heading': 'Plugin Starter',
  'panel.subtitle': 'This panel is a real React component; the button calls the Host half through a Typert Remote.',
  'panel.nameLabel': 'Name',
  'panel.namePlaceholder': 'Leave empty to greet the world',
  'panel.greet': 'Greet',
  'panel.loading': 'Calling…',
  'panel.hint': 'No call yet.',
  'panel.atLabel': 'Host time',
  'panel.error': 'Call failed:',
  'command.label': 'Open Plugin Starter',
  'command.description': 'Open the plugin starter panel in the right sidebar.',
}

const ja: Dict = {
  'tab.title': 'スターター',
  'guide.title': 'プラグインスターター',
  'guide.description': '最小構成のネイティブ DSH プラグイン:右サイドバーのパネルと Remote 呼び出し。',
  'panel.heading': 'プラグインスターター',
  'panel.subtitle': 'このパネルは実コンポーネントです。ボタンは Typert Remote 経由で Host 側を呼び出します。',
  'panel.nameLabel': '名前',
  'panel.namePlaceholder': '空欄なら世界に挨拶します',
  'panel.greet': '挨拶',
  'panel.loading': '呼び出し中…',
  'panel.hint': 'まだ呼び出し結果はありません。',
  'panel.atLabel': 'Host 時刻',
  'panel.error': '呼び出しに失敗しました:',
  'command.label': 'プラグインスターターを開く',
  'command.description': '右サイドバーでプラグインスターターのパネルを開きます。',
}

const es: Dict = {
  'tab.title': 'Plantilla',
  'guide.title': 'Plantilla de plugin',
  'guide.description': 'Un plugin nativo mínimo para DSH: panel en la barra lateral derecha y una llamada Remote.',
  'panel.heading': 'Plantilla de plugin',
  'panel.subtitle': 'Este panel es un componente React real; el botón llama a la mitad Host mediante un Typert Remote.',
  'panel.nameLabel': 'Nombre',
  'panel.namePlaceholder': 'Déjalo vacío para saludar al mundo',
  'panel.greet': 'Saludar',
  'panel.loading': 'Llamando…',
  'panel.hint': 'Aún no hay resultado.',
  'panel.atLabel': 'Hora del Host',
  'panel.error': 'La llamada falló:',
  'command.label': 'Abrir la plantilla',
  'command.description': 'Abre el panel de la plantilla en la barra lateral derecha.',
}

const fr: Dict = {
  'tab.title': 'Modèle',
  'guide.title': 'Modèle de plugin',
  'guide.description': 'Un plugin DSH natif minimal : un panneau dans la barre latérale droite et un appel Remote.',
  'panel.heading': 'Modèle de plugin',
  'panel.subtitle': 'Ce panneau est un vrai composant React ; le bouton appelle la moitié Host via un Typert Remote.',
  'panel.nameLabel': 'Nom',
  'panel.namePlaceholder': 'Laissez vide pour saluer le monde',
  'panel.greet': 'Saluer',
  'panel.loading': 'Appel en cours…',
  'panel.hint': 'Aucun résultat pour le moment.',
  'panel.atLabel': 'Heure du Host',
  'panel.error': "L'appel a échoué :",
  'command.label': 'Ouvrir le modèle',
  'command.description': 'Ouvre le panneau du modèle dans la barre latérale droite.',
}

const de: Dict = {
  'tab.title': 'Vorlage',
  'guide.title': 'Plugin-Vorlage',
  'guide.description': 'Ein minimales natives DSH-Plugin: Seitenleisten-Panel und ein Remote-Aufruf.',
  'panel.heading': 'Plugin-Vorlage',
  'panel.subtitle': 'Dieses Panel ist eine echte React-Komponente; die Schaltfläche ruft die Host-Hälfte über einen Typert Remote auf.',
  'panel.nameLabel': 'Name',
  'panel.namePlaceholder': 'Leer lassen, um die Welt zu grüßen',
  'panel.greet': 'Grüßen',
  'panel.loading': 'Aufruf läuft…',
  'panel.hint': 'Noch kein Ergebnis.',
  'panel.atLabel': 'Host-Zeit',
  'panel.error': 'Aufruf fehlgeschlagen:',
  'command.label': 'Plugin-Vorlage öffnen',
  'command.description': 'Öffnet das Vorlagen-Panel in der rechten Seitenleiste.',
}

const ru: Dict = {
  'tab.title': 'Шаблон',
  'guide.title': 'Шаблон плагина',
  'guide.description': 'Минимальный нативный плагин DSH: панель в правой боковой панели и вызов Remote.',
  'panel.heading': 'Шаблон плагина',
  'panel.subtitle': 'Эта панель — настоящий React-компонент; кнопка вызывает Host-часть через Typert Remote.',
  'panel.nameLabel': 'Имя',
  'panel.namePlaceholder': 'Оставьте пустым, чтобы поприветствовать мир',
  'panel.greet': 'Поприветствовать',
  'panel.loading': 'Вызов…',
  'panel.hint': 'Результата пока нет.',
  'panel.atLabel': 'Время Host',
  'panel.error': 'Вызов не удался:',
  'command.label': 'Открыть шаблон',
  'command.description': 'Открывает панель шаблона в правой боковой панели.',
}

const pt: Dict = {
  'tab.title': 'Modelo',
  'guide.title': 'Modelo de plugin',
  'guide.description': 'Um plugin DSH nativo mínimo: painel na barra lateral direita e uma chamada Remote.',
  'panel.heading': 'Modelo de plugin',
  'panel.subtitle': 'Este painel é um componente React real; o botão chama a metade Host por meio de um Typert Remote.',
  'panel.nameLabel': 'Nome',
  'panel.namePlaceholder': 'Deixe vazio para cumprimentar o mundo',
  'panel.greet': 'Cumprimentar',
  'panel.loading': 'Chamando…',
  'panel.hint': 'Nenhum resultado ainda.',
  'panel.atLabel': 'Hora do Host',
  'panel.error': 'A chamada falhou:',
  'command.label': 'Abrir o modelo',
  'command.description': 'Abre o painel do modelo na barra lateral direita.',
}

/** All dictionaries, keyed by DSH locale id. */
export const DICTS: Record<(typeof LOCALE_IDS)[number], Dict> = { zh, en, ja, es, fr, de, ru, pt }
