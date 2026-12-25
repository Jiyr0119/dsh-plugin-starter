/**
 * Dictionaries for the eight locale ids DSH ships (zh + en + ja/es/fr/de/ru/pt).
 *
 * Two rules, both encoded in `test/locales.test.ts`:
 * - every locale carries exactly the same key set (no raw keys leaking into the UI);
 * - a third-party plugin registers only its own namespace, never a built-in id.
 *
 * `zh` is the reference dictionary: new keys are added there first. The title keys
 * (`tab.title`, `guide.title`, `panel.heading`) carry the plugin's display title; keep
 * them in step when the plugin is renamed.
 */
export const LOCALE_IDS = ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'] as const

/** One dictionary: key → localized string. */
export type Dict = Record<string, string>

const zh: Dict = {
  'tab.title': {{TITLE_LITERAL}},
  'guide.title': {{TITLE_LITERAL}},
  'guide.description': '打开侧栏面板：输入名字，向 Host 要一句问候。',
  'panel.heading': {{TITLE_LITERAL}},
  'panel.lead': '输入名字，向 Host 要一句问候。回复来自 Host 的 greet 方法。',
  'panel.input.label': '名字',
  'panel.input.placeholder': '例如 Ada',
  'panel.submit': '打招呼',
  'panel.submit.loading': '问候中…',
  'panel.loading': '正在询问 Host…',
  'panel.result.label': '回复',
  'panel.error.noRemote': 'Host 尚未连接，请稍后再试。',
  'panel.error.badResponse': 'Host 返回了面板无法解析的内容。',
  'panel.crashed': '面板渲染时出错。',
}

const en: Dict = {
  'tab.title': {{TITLE_LITERAL}},
  'guide.title': {{TITLE_LITERAL}},
  'guide.description': 'Open the sidebar panel: type a name and get a greeting from the Host.',
  'panel.heading': {{TITLE_LITERAL}},
  'panel.lead': 'Type a name and ask the Host for a greeting. The reply comes from the Host greet method.',
  'panel.input.label': 'Name',
  'panel.input.placeholder': 'e.g. Ada',
  'panel.submit': 'Greet',
  'panel.submit.loading': 'Greeting…',
  'panel.loading': 'Asking the Host…',
  'panel.result.label': 'Reply',
  'panel.error.noRemote': 'The Host is not connected yet. Try again in a moment.',
  'panel.error.badResponse': 'The Host answered with something this panel could not read.',
  'panel.crashed': 'The panel hit an error while rendering.',
}

const ja: Dict = {
  'tab.title': {{TITLE_LITERAL}},
  'guide.title': {{TITLE_LITERAL}},
  'guide.description': 'サイドバーのパネルを開きます。名前を入力すると Host から挨拶が返ります。',
  'panel.heading': {{TITLE_LITERAL}},
  'panel.lead': '名前を入力して Host に挨拶を頼みます。返信は Host の greet メソッドから届きます。',
  'panel.input.label': '名前',
  'panel.input.placeholder': '例: Ada',
  'panel.submit': '挨拶する',
  'panel.submit.loading': '挨拶中…',
  'panel.loading': 'Host に問い合わせ中…',
  'panel.result.label': '返信',
  'panel.error.noRemote': 'Host はまだ接続されていません。少し待ってからもう一度お試しください。',
  'panel.error.badResponse': 'Host から、このパネルでは読めない形式の応答が返りました。',
  'panel.crashed': 'パネルの描画中にエラーが発生しました。',
}

const es: Dict = {
  'tab.title': {{TITLE_LITERAL}},
  'guide.title': {{TITLE_LITERAL}},
  'guide.description': 'Abre el panel lateral: escribe un nombre y recibe un saludo del Host.',
  'panel.heading': {{TITLE_LITERAL}},
  'panel.lead': 'Escribe un nombre y pide un saludo al Host. La respuesta viene del método greet del Host.',
  'panel.input.label': 'Nombre',
  'panel.input.placeholder': 'p. ej. Ada',
  'panel.submit': 'Saludar',
  'panel.submit.loading': 'Saludando…',
  'panel.loading': 'Consultando al Host…',
  'panel.result.label': 'Respuesta',
  'panel.error.noRemote': 'El Host aún no está conectado. Inténtalo de nuevo en un momento.',
  'panel.error.badResponse': 'El Host respondió algo que este panel no pudo leer.',
  'panel.crashed': 'El panel encontró un error al dibujarse.',
}

const fr: Dict = {
  'tab.title': {{TITLE_LITERAL}},
  'guide.title': {{TITLE_LITERAL}},
  'guide.description': 'Ouvre le panneau latéral : saisissez un nom et recevez un salut de l’Host.',
  'panel.heading': {{TITLE_LITERAL}},
  'panel.lead': 'Saisissez un nom et demandez un salut à l’Host. La réponse vient de la méthode greet de l’Host.',
  'panel.input.label': 'Nom',
  'panel.input.placeholder': 'ex. Ada',
  'panel.submit': 'Saluer',
  'panel.submit.loading': 'Salutation…',
  'panel.loading': 'Interrogation de l’Host…',
  'panel.result.label': 'Réponse',
  'panel.error.noRemote': 'L’Host n’est pas encore connecté. Réessayez dans un instant.',
  'panel.error.badResponse': 'L’Host a renvoyé une réponse que ce panneau ne sait pas lire.',
  'panel.crashed': 'Le panneau a rencontré une erreur au rendu.',
}

const de: Dict = {
  'tab.title': {{TITLE_LITERAL}},
  'guide.title': {{TITLE_LITERAL}},
  'guide.description': 'Öffnet das Panel in der Seitenleiste: Namen eingeben und einen Gruß vom Host erhalten.',
  'panel.heading': {{TITLE_LITERAL}},
  'panel.lead': 'Namen eingeben und den Host um einen Gruß bitten. Die Antwort kommt von der greet-Methode des Hosts.',
  'panel.input.label': 'Name',
  'panel.input.placeholder': 'z. B. Ada',
  'panel.submit': 'Grüßen',
  'panel.submit.loading': 'Gruß wird gesendet…',
  'panel.loading': 'Host wird gefragt…',
  'panel.result.label': 'Antwort',
  'panel.error.noRemote': 'Der Host ist noch nicht verbunden. Bitte gleich noch einmal versuchen.',
  'panel.error.badResponse': 'Der Host hat etwas geantwortet, das dieses Panel nicht lesen kann.',
  'panel.crashed': 'Beim Rendern des Panels ist ein Fehler aufgetreten.',
}

const ru: Dict = {
  'tab.title': {{TITLE_LITERAL}},
  'guide.title': {{TITLE_LITERAL}},
  'guide.description': 'Открывает панель в боковой колонке: введите имя и получите приветствие от Host.',
  'panel.heading': {{TITLE_LITERAL}},
  'panel.lead': 'Введите имя и попросите у Host приветствие. Ответ приходит из метода greet на Host.',
  'panel.input.label': 'Имя',
  'panel.input.placeholder': 'например, Ada',
  'panel.submit': 'Поздороваться',
  'panel.submit.loading': 'Приветствуем…',
  'panel.loading': 'Запрос к Host…',
  'panel.result.label': 'Ответ',
  'panel.error.noRemote': 'Host ещё не подключён. Попробуйте чуть позже.',
  'panel.error.badResponse': 'Host вернул ответ, который эта панель не смогла разобрать.',
  'panel.crashed': 'При отрисовке панели произошла ошибка.',
}

const pt: Dict = {
  'tab.title': {{TITLE_LITERAL}},
  'guide.title': {{TITLE_LITERAL}},
  'guide.description': 'Abre o painel lateral: digite um nome e receba uma saudação do Host.',
  'panel.heading': {{TITLE_LITERAL}},
  'panel.lead': 'Digite um nome e peça uma saudação ao Host. A resposta vem do método greet do Host.',
  'panel.input.label': 'Nome',
  'panel.input.placeholder': 'ex.: Ada',
  'panel.submit': 'Cumprimentar',
  'panel.submit.loading': 'Cumprimentando…',
  'panel.loading': 'Perguntando ao Host…',
  'panel.result.label': 'Resposta',
  'panel.error.noRemote': 'O Host ainda não está conectado. Tente novamente em instantes.',
  'panel.error.badResponse': 'O Host respondeu algo que este painel não conseguiu ler.',
  'panel.crashed': 'O painel encontrou um erro ao renderizar.',
}

/** All dictionaries, keyed by DSH locale id. */
export const DICTS: Record<(typeof LOCALE_IDS)[number], Dict> = { zh, en, ja, es, fr, de, ru, pt }
