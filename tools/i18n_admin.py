# Erzeugt admin/jsonConfig.json (englische Grundtexte) und admin/i18n/<lang>.json
# Aufruf: python3 tools/i18n_admin.py   (im Adapter-Verzeichnis)
import json, os

LANGS = ['en', 'de', 'ru', 'pt', 'nl', 'fr', 'it', 'es', 'pl', 'uk', 'zh-cn']

# Schlüssel = englischer Text; Werte in der Reihenfolge: de, ru, pt, nl, fr, it, es, pl, uk, zh-cn
T = {
    'GitHub': ['GitHub', 'GitHub', 'GitHub', 'GitHub', 'GitHub', 'GitHub', 'GitHub', 'GitHub', 'GitHub', 'GitHub'],
    'GitHub account': ['GitHub-Konto', 'Аккаунт GitHub', 'Conta GitHub', 'GitHub-account', 'Compte GitHub', 'Account GitHub', 'Cuenta de GitHub', 'Konto GitHub', 'Обліковий запис GitHub', 'GitHub 账户'],
    'GitHub user or organisation': ['GitHub-Benutzer oder Organisation', 'Пользователь или организация GitHub', 'Utilizador ou organização GitHub', 'GitHub-gebruiker of organisatie', 'Utilisateur ou organisation GitHub', 'Utente o organizzazione GitHub', 'Usuario u organización de GitHub', 'Użytkownik lub organizacja GitHub', 'Користувач або організація GitHub', 'GitHub 用户或组织'],
    'e.g. ioBroker': ['z. B. ioBroker', 'напр. ioBroker', 'p. ex. ioBroker', 'bv. ioBroker', 'p. ex. ioBroker', 'es. ioBroker', 'p. ej. ioBroker', 'np. ioBroker', 'напр. ioBroker', '例如 ioBroker'],
    'Personal access token (optional)': ['Persönlicher Zugriffstoken (optional)', 'Персональный токен доступа (необязательно)', 'Token de acesso pessoal (opcional)', 'Persoonlijk toegangstoken (optioneel)', "Jeton d'accès personnel (facultatif)", 'Token di accesso personale (facoltativo)', 'Token de acceso personal (opcional)', 'Osobisty token dostępu (opcjonalnie)', 'Персональний токен доступу (необов’язково)', '个人访问令牌（可选）'],
    'Without token only public repositories and 60 requests per hour. With token 5000 requests per hour and private repositories. Read-only rights are enough.': ['Ohne Token nur öffentliche Repositories und 60 Anfragen pro Stunde. Mit Token 5000 Anfragen pro Stunde und private Repositories. Nur-Lese-Rechte reichen.', 'Без токена только публичные репозитории и 60 запросов в час. С токеном 5000 запросов в час и приватные репозитории. Достаточно прав только на чтение.', 'Sem token só repositórios públicos e 60 pedidos por hora. Com token 5000 pedidos por hora e repositórios privados. Bastam direitos só de leitura.', 'Zonder token alleen openbare repositories en 60 verzoeken per uur. Met token 5000 verzoeken per uur en privé-repositories. Alleen-lezen rechten zijn genoeg.', "Sans jeton, seulement les dépôts publics et 60 requêtes par heure. Avec jeton, 5000 requêtes par heure et dépôts privés. Des droits en lecture seule suffisent.", "Senza token solo repository pubblici e 60 richieste all'ora. Con token 5000 richieste all'ora e repository privati. Bastano diritti di sola lettura.", 'Sin token solo repositorios públicos y 60 solicitudes por hora. Con token 5000 solicitudes por hora y repositorios privados. Bastan permisos de solo lectura.', 'Bez tokena tylko publiczne repozytoria i 60 zapytań na godzinę. Z tokenem 5000 zapytań na godzinę i prywatne repozytoria. Wystarczą uprawnienia tylko do odczytu.', 'Без токена лише публічні репозиторії та 60 запитів на годину. З токеном 5000 запитів на годину й приватні репозиторії. Достатньо прав лише на читання.', '无令牌时仅限公共仓库，每小时 60 次请求。有令牌时每小时 5000 次请求，并包含私有仓库。只读权限即可。'],
    'Create a token on GitHub (fine-grained, read-only: Metadata, Issues, Pull requests, Actions, Contents)': ['Token auf GitHub erstellen (fine-grained, nur lesen: Metadata, Issues, Pull requests, Actions, Contents)', 'Создать токен на GitHub (fine-grained, только чтение: Metadata, Issues, Pull requests, Actions, Contents)', 'Criar token no GitHub (fine-grained, só leitura: Metadata, Issues, Pull requests, Actions, Contents)', 'Token aanmaken op GitHub (fine-grained, alleen lezen: Metadata, Issues, Pull requests, Actions, Contents)', 'Créer un jeton sur GitHub (fine-grained, lecture seule : Metadata, Issues, Pull requests, Actions, Contents)', 'Crea un token su GitHub (fine-grained, sola lettura: Metadata, Issues, Pull requests, Actions, Contents)', 'Crear un token en GitHub (fine-grained, solo lectura: Metadata, Issues, Pull requests, Actions, Contents)', 'Utwórz token na GitHub (fine-grained, tylko odczyt: Metadata, Issues, Pull requests, Actions, Contents)', 'Створити токен на GitHub (fine-grained, лише читання: Metadata, Issues, Pull requests, Actions, Contents)', '在 GitHub 上创建令牌（fine-grained，只读：Metadata、Issues、Pull requests、Actions、Contents）'],
    "For private repositories: \"Repository access\" = All repositories AND under \"Permissions\" add Actions, Contents, Issues and Pull requests (read-only). Without permissions private repositories stay invisible.": ["Für private Repositories: „Repository access“ = All repositories UND unter „Permissions“ Actions, Contents, Issues und Pull requests hinzufügen (Read-only). Ohne Rechte bleiben private Repositories unsichtbar.", "Для приватных репозиториев: «Repository access» = All repositories И в «Permissions» добавить Actions, Contents, Issues и Pull requests (Read-only). Без прав приватные репозитории не видны.", "Para repositórios privados: «Repository access» = All repositories E em «Permissions» adicionar Actions, Contents, Issues e Pull requests (Read-only). Sem permissões os repositórios privados ficam invisíveis.", "Voor privé-repositories: „Repository access” = All repositories EN onder „Permissions” Actions, Contents, Issues en Pull requests toevoegen (Read-only). Zonder rechten blijven privé-repositories onzichtbaar.", "Pour les dépôts privés : « Repository access » = All repositories ET sous « Permissions » ajouter Actions, Contents, Issues et Pull requests (Read-only). Sans droits, les dépôts privés restent invisibles.", "Per i repository privati: «Repository access» = All repositories E in «Permissions» aggiungere Actions, Contents, Issues e Pull requests (Read-only). Senza permessi i repository privati restano invisibili.", "Para repositorios privados: «Repository access» = All repositories Y en «Permissions» añadir Actions, Contents, Issues y Pull requests (Read-only). Sin permisos los repositorios privados siguen invisibles.", "Dla prywatnych repozytoriów: „Repository access” = All repositories ORAZ w „Permissions” dodaj Actions, Contents, Issues i Pull requests (Read-only). Bez uprawnień prywatne repozytoria są niewidoczne.", "Для приватних репозиторіїв: «Repository access» = All repositories ТА в «Permissions» додати Actions, Contents, Issues і Pull requests (Read-only). Без прав приватні репозиторії невидимі.", "私有仓库：“Repository access”选 All repositories，并在“Permissions”中添加 Actions、Contents、Issues 和 Pull requests（Read-only）。没有权限时私有仓库不可见。"],
    "Table as JSON (summary.json): downloads of the latest release for repositories without installation count": ["Tabelle als JSON (summary.json): Downloads des neuesten Releases bei Repositories ohne Installationszahl", "Таблица JSON (summary.json): загрузки последнего релиза для репозиториев без числа установок", "Tabela JSON (summary.json): downloads do release mais recente para repositórios sem número de instalações", "Tabel als JSON (summary.json): downloads van de nieuwste release voor repositories zonder aantal installaties", "Tableau JSON (summary.json) : téléchargements de la dernière version pour les dépôts sans nombre d'installations", "Tabella JSON (summary.json): download dell'ultima release per i repository senza numero di installazioni", "Tabla JSON (summary.json): descargas de la última versión para repositorios sin número de instalaciones", "Tabela JSON (summary.json): pobrania najnowszego wydania dla repozytoriów bez liczby instalacji", "Таблиця JSON (summary.json): завантаження останнього релізу для репозиторіїв без кількості встановлень", "JSON 表格 (summary.json)：无安装数的仓库显示最新发布的下载量"],
    "Field downloadsLatest \u2013 for ioBroker adapters with installation count it stays empty": ["Feld downloadsLatest – bei ioBroker-Adaptern mit Installationszahl bleibt es leer", "Поле downloadsLatest – для адаптеров ioBroker с числом установок остаётся пустым", "Campo downloadsLatest – fica vazio para adaptadores ioBroker com número de instalações", "Veld downloadsLatest – blijft leeg bij ioBroker-adapters met aantal installaties", "Champ downloadsLatest – reste vide pour les adaptateurs ioBroker avec nombre d'installations", "Campo downloadsLatest – resta vuoto per gli adattatori ioBroker con numero di installazioni", "Campo downloadsLatest – queda vacío en adaptadores ioBroker con número de instalaciones", "Pole downloadsLatest – pozostaje puste dla adapterów ioBroker z liczbą instalacji", "Поле downloadsLatest – для адаптерів ioBroker із кількістю встановлень лишається порожнім", "字段 downloadsLatest – 对有安装数的 ioBroker 适配器保持为空"],
    'Update interval (minutes)': ['Abfrage-Intervall (Minuten)', 'Интервал обновления (минуты)', 'Intervalo de atualização (minutos)', 'Update-interval (minuten)', 'Intervalle de mise à jour (minutes)', 'Intervallo di aggiornamento (minuti)', 'Intervalo de actualización (minutos)', 'Interwał aktualizacji (minuty)', 'Інтервал оновлення (хвилини)', '更新间隔（分钟）'],
    'At least 5 minutes, without token at least 15 minutes': ['Mindestens 5 Minuten, ohne Token mindestens 15 Minuten', 'Минимум 5 минут, без токена минимум 15 минут', 'Pelo menos 5 minutos, sem token pelo menos 15 minutos', 'Minstens 5 minuten, zonder token minstens 15 minuten', 'Au moins 5 minutes, sans jeton au moins 15 minutes', 'Almeno 5 minuti, senza token almeno 15 minuti', 'Al menos 5 minutos, sin token al menos 15 minutos', 'Co najmniej 5 minut, bez tokena co najmniej 15 minut', 'Щонайменше 5 хвилин, без токена щонайменше 15 хвилин', '至少 5 分钟，无令牌时至少 15 分钟'],
    'Timeout per request (seconds)': ['Timeout pro Anfrage (Sekunden)', 'Тайм-аут запроса (секунды)', 'Tempo limite por pedido (segundos)', 'Time-out per verzoek (seconden)', "Délai d'attente par requête (secondes)", 'Timeout per richiesta (secondi)', 'Tiempo de espera por solicitud (segundos)', 'Limit czasu na zapytanie (sekundy)', 'Тайм-аут запиту (секунди)', '每次请求超时（秒）'],
    'Options': ['Optionen', 'Параметры', 'Opções', 'Opties', 'Options', 'Opzioni', 'Opciones', 'Opcje', 'Параметри', '选项'],
    'Do not count issues and pull requests from bots (e.g. Dependabot)': ['Issues und Pull-Requests von Bots nicht mitzählen (z. B. Dependabot)', 'Не учитывать задачи и pull request от ботов (напр. Dependabot)', 'Não contar issues e pull requests de bots (p. ex. Dependabot)', 'Issues en pull requests van bots niet meetellen (bv. Dependabot)', 'Ne pas compter les issues et pull requests des bots (p. ex. Dependabot)', 'Non contare issue e pull request dei bot (es. Dependabot)', 'No contar issues y pull requests de bots (p. ej. Dependabot)', 'Nie licz zgłoszeń i pull requestów od botów (np. Dependabot)', 'Не враховувати задачі та pull request від ботів (напр. Dependabot)', '不统计机器人（如 Dependabot）创建的 issue 和拉取请求'],
    'They are counted separately in botItems and do not trigger "new activity"': ['Sie werden getrennt in botItems gezählt und lösen keine „neue Aktivität“ aus', 'Они считаются отдельно в botItems и не вызывают «новую активность»', 'São contados à parte em botItems e não disparam «nova atividade»', 'Ze worden apart geteld in botItems en activeren geen „nieuwe activiteit”', 'Elles sont comptées à part dans botItems et ne déclenchent pas de « nouvelle activité »', 'Vengono contati a parte in botItems e non attivano «nuova attività»', 'Se cuentan aparte en botItems y no activan «nueva actividad»', 'Są liczone osobno w botItems i nie wywołują „nowej aktywności”', 'Вони рахуються окремо в botItems і не викликають «нову активність»', '它们单独计入 botItems，不会触发“新活动”'],
    'Statistics for ioBroker adapters (npm downloads, installations, stable version)': ['Statistik für ioBroker-Adapter (npm-Downloads, Installationen, Stable-Version)', 'Статистика адаптеров ioBroker (загрузки npm, установки, стабильная версия)', 'Estatísticas de adaptadores ioBroker (downloads npm, instalações, versão estável)', 'Statistieken voor ioBroker-adapters (npm-downloads, installaties, stabiele versie)', "Statistiques des adaptateurs ioBroker (téléchargements npm, installations, version stable)", 'Statistiche degli adattatori ioBroker (download npm, installazioni, versione stabile)', 'Estadísticas de adaptadores ioBroker (descargas npm, instalaciones, versión estable)', 'Statystyki adapterów ioBroker (pobrania npm, instalacje, wersja stabilna)', 'Статистика адаптерів ioBroker (завантаження npm, встановлення, стабільна версія)', 'ioBroker 适配器统计（npm 下载量、安装数、稳定版本）'],
    'Repositories named ioBroker.<name> are detected automatically; updated every 6 hours': ['Repositories mit dem Namen ioBroker.<name> werden automatisch erkannt; Aktualisierung alle 6 Stunden', 'Репозитории с именем ioBroker.<name> определяются автоматически; обновление каждые 6 часов', 'Repositórios com o nome ioBroker.<name> são detetados automaticamente; atualização a cada 6 horas', 'Repositories met de naam ioBroker.<name> worden automatisch herkend; elke 6 uur bijgewerkt', 'Les dépôts nommés ioBroker.<name> sont détectés automatiquement ; mise à jour toutes les 6 heures', 'I repository chiamati ioBroker.<name> vengono riconosciuti automaticamente; aggiornamento ogni 6 ore', 'Los repositorios llamados ioBroker.<name> se detectan automáticamente; actualización cada 6 horas', 'Repozytoria o nazwie ioBroker.<name> są wykrywane automatycznie; aktualizacja co 6 godzin', 'Репозиторії з назвою ioBroker.<name> визначаються автоматично; оновлення кожні 6 годин', '名为 ioBroker.<name> 的仓库会自动识别；每 6 小时更新一次'],
    'Repositories': ['Repositories', 'Репозитории', 'Repositórios', 'Repositories', 'Dépôts', 'Repository', 'Repositorios', 'Repozytoria', 'Репозиторії', '仓库'],
    'Which repositories': ['Welche Repositories', 'Какие репозитории', 'Quais repositórios', 'Welke repositories', 'Quels dépôts', 'Quali repository', 'Qué repositorios', 'Które repozytoria', 'Які репозиторії', '哪些仓库'],
    'All (except the ones switched off in the table)': ['Alle (außer den in der Tabelle ausgeschalteten)', 'Все (кроме отключённых в таблице)', 'Todos (exceto os desligados na tabela)', 'Alle (behalve de in de tabel uitgeschakelde)', 'Tous (sauf ceux désactivés dans le tableau)', 'Tutti (tranne quelli disattivati nella tabella)', 'Todos (excepto los desactivados en la tabla)', 'Wszystkie (oprócz wyłączonych w tabeli)', 'Усі (крім вимкнених у таблиці)', '全部（表格中关闭的除外）'],
    'Only the ones switched on in the table': ['Nur die in der Tabelle eingeschalteten', 'Только включённые в таблице', 'Só os ligados na tabela', 'Alleen de in de tabel ingeschakelde', 'Seulement ceux activés dans le tableau', 'Solo quelli attivati nella tabella', 'Solo los activados en la tabla', 'Tylko włączone w tabeli', 'Лише ввімкнені в таблиці', '仅表格中开启的'],
    'New repositories appear automatically': ['Neue Repositories erscheinen automatisch', 'Новые репозитории появляются автоматически', 'Novos repositórios aparecem automaticamente', 'Nieuwe repositories verschijnen automatisch', 'Les nouveaux dépôts apparaissent automatiquement', 'I nuovi repository compaiono automaticamente', 'Los repositorios nuevos aparecen automáticamente', 'Nowe repozytoria pojawiają się automatycznie', 'Нові репозиторії з’являються автоматично', '新仓库会自动出现'],
    'Include forks': ['Forks einbeziehen', 'Включать форки', 'Incluir forks', 'Forks meenemen', 'Inclure les forks', 'Includi i fork', 'Incluir forks', 'Uwzględnij forki', 'Включати форки', '包含复刻'],
    'Include archived repositories': ['Archivierte Repositories einbeziehen', 'Включать архивные репозитории', 'Incluir repositórios arquivados', 'Gearchiveerde repositories meenemen', 'Inclure les dépôts archivés', 'Includi i repository archiviati', 'Incluir repositorios archivados', 'Uwzględnij zarchiwizowane repozytoria', 'Включати архівовані репозиторії', '包含已归档的仓库'],
    'Include private repositories (needs a token)': ['Private Repositories einbeziehen (braucht ein Token)', 'Включать приватные репозитории (нужен токен)', 'Incluir repositórios privados (precisa de token)', 'Privé-repositories meenemen (token nodig)', 'Inclure les dépôts privés (jeton nécessaire)', 'Includi i repository privati (serve un token)', 'Incluir repositorios privados (requiere token)', 'Uwzględnij prywatne repozytoria (wymaga tokena)', 'Включати приватні репозиторії (потрібен токен)', '包含私有仓库（需要令牌）'],
    'Load repositories into the table': ['Repositories in die Tabelle laden', 'Загрузить репозитории в таблицу', 'Carregar repositórios na tabela', 'Repositories in de tabel laden', 'Charger les dépôts dans le tableau', 'Carica i repository nella tabella', 'Cargar repositorios en la tabla', 'Wczytaj repozytoria do tabeli', 'Завантажити репозиторії в таблицю', '将仓库载入表格'],
    'Existing settings in the table are kept. The instance must be running.': ['Vorhandene Einstellungen in der Tabelle bleiben erhalten. Die Instanz muss laufen.', 'Существующие настройки в таблице сохраняются. Экземпляр должен работать.', 'As definições existentes na tabela mantêm-se. A instância tem de estar a correr.', 'Bestaande instellingen in de tabel blijven behouden. De instantie moet draaien.', "Les réglages existants du tableau sont conservés. L'instance doit être en cours d'exécution.", "Le impostazioni esistenti nella tabella restano. L'istanza deve essere in esecuzione.", 'Los ajustes existentes en la tabla se conservan. La instancia debe estar en marcha.', 'Istniejące ustawienia w tabeli zostają zachowane. Instancja musi działać.', 'Наявні налаштування в таблиці зберігаються. Екземпляр має працювати.', '表格中的现有设置会保留。实例必须正在运行。'],
    'Table is optional: only needed to switch repositories off or on, or to set the adapter name.': ['Die Tabelle ist optional: nur nötig, um Repositories aus- oder einzuschalten oder den Adapternamen festzulegen.', 'Таблица необязательна: нужна только для отключения/включения репозиториев или указания имени адаптера.', 'A tabela é opcional: só é precisa para desligar ou ligar repositórios ou definir o nome do adaptador.', 'De tabel is optioneel: alleen nodig om repositories uit of aan te zetten of de adapternaam in te stellen.', "Le tableau est facultatif : nécessaire seulement pour désactiver ou activer des dépôts ou définir le nom de l'adaptateur.", "La tabella è facoltativa: serve solo per disattivare o attivare repository o impostare il nome dell'adattatore.", 'La tabla es opcional: solo hace falta para desactivar o activar repositorios o fijar el nombre del adaptador.', 'Tabela jest opcjonalna: potrzebna tylko do wyłączania lub włączania repozytoriów albo ustawienia nazwy adaptera.', 'Таблиця необов’язкова: потрібна лише, щоб вимкнути чи ввімкнути репозиторії або задати назву адаптера.', '表格为可选项：仅在需要关闭或开启仓库、或设置适配器名称时使用。'],
    'Repository': ['Repository', 'Репозиторий', 'Repositório', 'Repository', 'Dépôt', 'Repository', 'Repositorio', 'Repozytorium', 'Репозиторій', '仓库'],
    'Show': ['Anzeigen', 'Показывать', 'Mostrar', 'Tonen', 'Afficher', 'Mostra', 'Mostrar', 'Pokaż', 'Показувати', '显示'],
    'ioBroker adapter name': ['ioBroker-Adaptername', 'Имя адаптера ioBroker', 'Nome do adaptador ioBroker', 'ioBroker-adapternaam', "Nom de l'adaptateur ioBroker", "Nome dell'adattatore ioBroker", 'Nombre del adaptador ioBroker', 'Nazwa adaptera ioBroker', 'Назва адаптера ioBroker', 'ioBroker 适配器名称'],
    'empty = automatic, - = no adapter statistics': ['leer = automatisch, - = keine Adapter-Statistik', 'пусто = автоматически, - = без статистики адаптера', 'vazio = automático, - = sem estatísticas do adaptador', 'leeg = automatisch, - = geen adapterstatistieken', "vide = automatique, - = pas de statistiques d'adaptateur", "vuoto = automatico, - = nessuna statistica dell'adattatore", 'vacío = automático, - = sin estadísticas del adaptador', 'puste = automatycznie, - = bez statystyk adaptera', 'порожньо = автоматично, - = без статистики адаптера', '留空 = 自动，- = 无适配器统计'],
    'Info': ['Info', 'Инфо', 'Info', 'Info', 'Info', 'Info', 'Info', 'Info', 'Інфо', '信息'],
}

LABEL_W = {'xs': 12, 'sm': 12, 'md': 6, 'lg': 4, 'xl': 4}


def W(**kw):
    return {**LABEL_W, **kw}


config = {
    'i18n': True,
    'type': 'tabs',
    'items': {
        'tabGithub': {
            'type': 'panel',
            'label': 'GitHub',
            'items': {
                'hdrAccount': {'type': 'header', 'text': 'GitHub account', 'size': 3},
                'owner': W(type='text', label='GitHub user or organisation', placeholder='e.g. ioBroker'),
                'token': W(type='password', label='Personal access token (optional)', repeat=False, visible=True, newLine=True, help='Without token only public repositories and 60 requests per hour. With token 5000 requests per hour and private repositories. Read-only rights are enough.'),
                'tokenLink': {'type': 'staticLink', 'text': 'Create a token on GitHub (fine-grained, read-only: Metadata, Issues, Pull requests, Actions, Contents)', 'href': 'https://github.com/settings/personal-access-tokens/new', 'newLine': True, 'button': False, 'xs': 12, 'sm': 12, 'md': 12, 'lg': 12, 'xl': 12},
                'tokenHint': {'type': 'staticText', 'text': 'For private repositories: "Repository access" = All repositories AND under "Permissions" add Actions, Contents, Issues and Pull requests (read-only). Without permissions private repositories stay invisible.', 'newLine': True, 'style': {'fontWeight': 'bold'}, 'xs': 12, 'sm': 12, 'md': 12, 'lg': 12, 'xl': 12},
                'interval': W(type='number', label='Update interval (minutes)', min=5, max=1440, newLine=True, help='At least 5 minutes, without token at least 15 minutes'),
                'timeout': W(type='number', label='Timeout per request (seconds)', min=3, max=120),
                'hdrOptions': {'type': 'header', 'text': 'Options', 'size': 3},
                'ignoreBots': {'type': 'checkbox', 'label': 'Do not count issues and pull requests from bots (e.g. Dependabot)', 'help': 'They are counted separately in botItems and do not trigger "new activity"', 'xs': 12, 'sm': 12, 'md': 12, 'lg': 12, 'xl': 12},
                'adapterStats': {'type': 'checkbox', 'label': 'Statistics for ioBroker adapters (npm downloads, installations, stable version)', 'help': 'Repositories named ioBroker.<name> are detected automatically; updated every 6 hours', 'newLine': True, 'xs': 12, 'sm': 12, 'md': 12, 'lg': 12, 'xl': 12},
                'jsonDownloadsLatest': {'type': 'checkbox', 'label': 'Table as JSON (summary.json): downloads of the latest release for repositories without installation count', 'help': 'Field downloadsLatest – for ioBroker adapters with installation count it stays empty', 'newLine': True, 'xs': 12, 'sm': 12, 'md': 12, 'lg': 12, 'xl': 12},
                '_donate': {'type': 'staticImage', 'src': 'coffee.png', 'href': 'https://buymeacoffee.com/alpi_brv', 'newLine': True,
                            'style': {'width': 200, 'height': 50, 'display': 'block', 'marginLeft': 'auto', 'marginTop': 16, 'marginRight': 16, 'marginBottom': 16, 'cursor': 'pointer'},
                            'xs': 12, 'sm': 12, 'md': 12, 'lg': 12, 'xl': 12},
            },
        },
        'tabRepos': {
            'type': 'panel',
            'label': 'Repositories',
            'items': {
                'mode': W(type='select', label='Which repositories', help='New repositories appear automatically', options=[
                    {'label': 'All (except the ones switched off in the table)', 'value': 'all'},
                    {'label': 'Only the ones switched on in the table', 'value': 'list'},
                ]),
                'forks': {'type': 'checkbox', 'label': 'Include forks', 'newLine': True, 'hidden': "data.mode === 'list'", 'xs': 12, 'sm': 6, 'md': 4, 'lg': 4, 'xl': 4},
                'archived': {'type': 'checkbox', 'label': 'Include archived repositories', 'hidden': "data.mode === 'list'", 'xs': 12, 'sm': 6, 'md': 4, 'lg': 4, 'xl': 4},
                'private': {'type': 'checkbox', 'label': 'Include private repositories (needs a token)', 'hidden': "data.mode === 'list'", 'xs': 12, 'sm': 6, 'md': 4, 'lg': 4, 'xl': 4},
                'loadRepos': {'type': 'sendTo', 'label': 'Load repositories into the table', 'command': 'loadRepos', 'variant': 'outlined', 'useNative': True, 'showProcess': True,
                              'jsonData': '{"owner": "${data.owner}", "token": "${data.token}", "list": ${JSON.stringify(data.list || [])}}',
                              'help': 'Existing settings in the table are kept. The instance must be running.', 'newLine': True, 'xs': 12, 'sm': 12, 'md': 6, 'lg': 4, 'xl': 4},
                'hintTable': {'type': 'staticText', 'text': 'Table is optional: only needed to switch repositories off or on, or to set the adapter name.', 'newLine': True, 'xs': 12, 'sm': 12, 'md': 12, 'lg': 12, 'xl': 12},
                'list': {
                    'type': 'table', 'newLine': True, 'xs': 12, 'sm': 12, 'md': 12, 'lg': 12, 'xl': 12,
                    'items': [
                        {'type': 'text', 'attr': 'repo', 'title': 'Repository', 'width': '35%', 'filter': True, 'sort': True},
                        {'type': 'checkbox', 'attr': 'show', 'title': 'Show', 'width': '10%', 'default': True},
                        {'type': 'text', 'attr': 'adapter', 'title': 'ioBroker adapter name', 'tooltip': 'empty = automatic, - = no adapter statistics', 'width': '25%'},
                        {'type': 'text', 'attr': 'info', 'title': 'Info', 'width': '30%', 'readOnly': True},
                    ],
                },
            },
        },
    },
}

# Prüfen, dass jeder Text übersetzt ist
used = set()


def collect(o):
    if isinstance(o, dict):
        for k in ('label', 'text', 'help', 'placeholder', 'title', 'tooltip'):
            if isinstance(o.get(k), str):
                used.add(o[k])
        for v in o.values():
            collect(v)
    elif isinstance(o, list):
        for v in o:
            collect(v)


collect(config)
missing = sorted(u for u in used if u not in T)
if missing:
    raise SystemExit('Fehlende Übersetzungen:\n' + '\n'.join(missing))

base = os.path.join(os.path.dirname(__file__), '..', 'admin')
os.makedirs(os.path.join(base, 'i18n'), exist_ok=True)
with open(os.path.join(base, 'jsonConfig.json'), 'w', encoding='utf-8') as f:
    json.dump(config, f, indent=2, ensure_ascii=False)
    f.write('\n')
for i, lang in enumerate(LANGS):
    out = {k: (k if lang == 'en' else v[i - 1]) for k, v in sorted(T.items()) if k in used}
    with open(os.path.join(base, 'i18n', f'{lang}.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, indent=2, ensure_ascii=False)
        f.write('\n')
print(f'{len(used)} Texte, {len(LANGS)} Sprachen')
