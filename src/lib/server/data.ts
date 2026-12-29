import type { Station } from '#lib/types.js';

const B = 'Ferrovia del Brennero';
const V = 'Ferrovia della Valsugana';
const R: string[][] = [[B], [V], [B, V]];

const stationRows: [number, string, string, number, number, number][] = [
	[2912, 'trentofs', 'Trento FS', 46.07224810063012, 11.119214853916196, 2],
	[685, 'bolzano', 'Bolzano', 46.49656316506866, 11.358614859132068, 0],
	[1943, 'ora', 'Ora', 46.36092426682081, 11.296871287421304, 0],
	[1706, 'mezzocorona', 'Mezzocorona', 46.20737958555397, 11.128475265479477, 0],
	[1545, 'lavis', 'Lavis', 46.14823475150998, 11.096274994470582, 0],
	[2440, 'rovereto', 'Rovereto', 45.89109383031191, 11.033940587207475, 0],
	[694, 'borghetto', "Borghetto sull'Adige", 45.696764321073516, 10.92708582463834, 0],
	[2090, 'peri', 'Peri', 45.65836167420163, 10.90041257467049, 0],
	[1252, 'domegliara', "Domegliara-Sant'Ambrogio", 45.52238953600898, 10.820587113472024, 0],
	[3025, 'verona', 'Verona Porta Nuova', 45.42845269880447, 10.982008923610254, 0],
	[4030, 'santachiara', 'Trento S. Chiara', 46.05413549349008, 11.135663623408977, 1],
	[4079, 'sanbartolameo', 'Trento S. Bartolameo', 46.04760529365945, 11.135257245851609, 1],
	[3106, 'villazzano', 'Villazzano', 46.04592632342654, 11.139324479257006, 1],
	[2270, 'povomesiano', 'Povo-Mesiano', 46.06535630630152, 11.14263561042483, 1],
	[2088, 'pergine', 'Pergine Valsugana', 46.0627963, 11.2323359, 1],
	[803, 'caldonazzo', 'Caldonazzo', 45.99747507490504, 11.26455984902087, 1],
	[1568, 'levicoterme', 'Levico Terme', 46.005760868708784, 11.30499111417164, 1],
	[3503, 'borgoest', 'Borgo Valsugana Est', 46.0523749376969, 11.463952179084858, 1],
	[1463, 'grigno', 'Grigno', 46.015132389836545, 11.624921009185599, 1],
	[2795, 'strigno', 'Strigno', 46.05119734847815, 11.514409175358631, 1],
	[2292, 'primolano', 'Primolano', 45.9654632157231, 11.700971759327679, 1],
	[1112, 'cismondelgrappa', 'Cismon del Grappa', 45.91962872949797, 11.729705735866421, 1],
	[911, 'carpanevalstagna', 'Carpanè-Valstagna', 45.86016708056311, 11.66111335438478, 1],
	[602, 'bassano', 'Bassano del Grappa', 45.7666368664187, 11.741322752385827, 1],
	[1852, 'mori', 'Mori', 45.861248430026514, 11.002382579148355, 0],
];

export const stationsList: Station[] = stationRows.map(
	([id, slug, name, latitude, longitude, r]) => ({
		id: String(id),
		slug,
		name,
		coordinates: { latitude, longitude },
		railways: R[r],
	}),
);

const parsePairs = (raw: string) =>
	Object.fromEntries(
		raw
			.trim()
			.split(/[|\n]+/)
			.map((entry) => entry.trim().split('=')),
	) as Record<string, string>;

export const customSlugs = parsePairs(`
20125=stazione|25045=valoni|25015=scienze|25055=povo1|25030=manci|25025=pante|25010=povocentrocivico
25405=mesiano|25410=mesianofs|24605=lodovico|21590=smm|21710=travai|21545=fiera|21595=portanuova
21745=portaquila|21580=romagnosi|21735=corallo|24335=formigheta|21050=cavalleggeri|21335=gerola
21775=fogazzaro|21755=questura|21130=bolghera|25205=borino|21355=arcivescovile|21005=castello
21440=maccanirotatoria|24610=sandona|21125=bezzifilzi|20120=palregione|21550=buc|21165=brenneromarconi
21754=bigcenter|21770=veronaeinaudi|21715=travaifiera|20115=pat|20145=gazzoletti|21045=centroschiara|21750=cave`);

export const customStopNames = parsePairs(`
25055=Povo Polo Scientifico|22055=Gardolo Piazzale Neufahrn|21045=3 Novembre Centro Santa Chiara
21050=3 Novembre Ponte Dei Cavalleggeri|22022=Gardolo 4 Novembre - 2 Giugno|22030=Gardolo 4 Novembre Canova
22025=Gardolo 4 Novembre Piscina|22035=Gardolo 4 Novembre Soprasasso|21120=Bettini Nido Madonna Bianca
22815=Gardolo Di Mezzo Dos Della Luna|22820=Gardolo Di Mezzo Maso Garbini|41022=Pressano Via Claudia Augusta
22555=Spini Palazzo Giano|21300=Fratelli Fontana Generale Cantore|21295=Fratelli Fontana Oberziner
21305=Fratelli Perini 3 Novembre|24810=Villamontagna Piazza Predaroi|20120=Piazza Dante Palazzo Regione
22660=Ghiaie Scuola Materna|22650=Ghiaie Zona Industriale FTM|20150=Dogana Stazione FTM
22020=Gardolo Stazione FTM|22205=Lamar Stazione FTM|29045=Lavis Stazione FTM|42042=Nave San Felice Stazione FTM
22625=Spini Zona Industriale FTM|22230=SS 12 Zona Industriale FTM|22075=Gardolo Svincolo SS 12
43052=Sorni SS 12|22715=SS 12 Bivio Meano|22720=SS 12 Canova|26040=SS 12 Casteller|26045=SS 12 Le Caverne
22705=SS 12 Paludi|22710=SS 12 Pioppeto|22730=SS 12 Sant'Anna|22725=SS 12 Talvera|25815=SS 349 Pozzata
28055=SS 45 Montevideo|21687=SS 45 San Giorgio|21685=SS 45 Scala|21680=SS 47 Muralta
24355=SP 131 Al Maso Specchio|24040=SP 131 Maso Pradiscola|24520=SP 131 Paganin|24350=SP 131 Residenza Silvana
23050=SP 76 Bivio San Lazzaro|22080=SP 76 Carpenedi|23055=SP 76 Dos di Lamar|23035=SP 76 Maregioli
23040=SP 76 Piac|23045=SP 76 Via Rossa|28060=SP 85 Bivio Sopramonte|28045=SP 85 Soraval
27050=SP 90 Maso Prudenza|44042=SP 131 Bivio Laste|21080=Apuleio Ponte San Giorgio|21105=Asiago San Bartolameo
21130=Bolghera Sant'Antonio|20105=Cavalcavia San Lorenzo|24035=Cognola San Vito|22065=Gardolo Sant'Anna
22070=Gardolo Sant'Anna Carpenedi|21335=Gerola Ospedale Santa Chiara|21350=Giovanelli Ospedale San Camillo
21465=Madonna Bianca San Gaetano|26025=Mattarello San Leonardo|23020=Meano Bivio San Lazzaro
42002=Nave San Felice|42032=Nave San Felice Case Tenaia|42012=Nave San Felice Maso Rover
42022=Nave San Felice Zona Stuadri|22680=Palazzine Maso Sant'Antonio|21535=Piave Parco Santa Chiara
21030=Ponte San Giorgio|25035=Povo Sant'Agata|21590=Rosmini Santa Maria Maggiore|24935=RSA San Bartolomeo
21595=San Francesco Porta Nuova|21600=San Lorenzo Funivia|21605=San Pio X Benevoli|21610=San Pio X Largo Prati
21615=San Pio X Matteotti|21635=Sanseverino San Nicolò|25510=Spré Santa Lucia|21690=Stella San Gaetano
28315=Vela San Giorgio|28320=Vela Scuole San Vigilio|21765=Verona San Bartolameo|23425=Vigo Meano San Pietro
21790=Vittorio Veneto San Giuseppe`);

const stopStationMap: Record<string, string> = {
	stazione: 'trentofs',
	mesianofs: 'povomesiano',
	'25650': 'villazzano',
	questura: 'sanbartolameo',
	'21010': 'santachiara',
};

export const getStationForStop = (slug: string) => stopStationMap[slug] || null;
export const getStopForStation = (slug: string) =>
	Object.keys(stopStationMap).find((k) => stopStationMap[k] === slug) || null;

export interface DestinationHub {
	id: string;
	name: string;
	shortName: string;
	subtitle: string;
	kind: 'station' | 'uni';
	coordinates: { latitude: number; longitude: number };
	radiusM: number;
	maxStops: number;
}

export const destinationHubs: DestinationHub[] = [
	{
		id: 'stazione',
		name: 'Piazza Dante · Stazione FS',
		shortName: 'Stazione FS',
		subtitle: 'Treni e Autostazione',
		kind: 'station',
		coordinates: { latitude: 46.07176, longitude: 11.11951 },
		radiusM: 260,
		maxStops: 5,
	},
	{
		id: 'povo',
		name: 'Povo · Polo Fabio Ferrari',
		shortName: 'Povo',
		subtitle: 'DISI, Fisica, Matematica, CIBIO',
		kind: 'uni',
		coordinates: { latitude: 46.06713, longitude: 11.15051 },
		radiusM: 420,
		maxStops: 5,
	},
	{
		id: 'mesiano',
		name: 'Mesiano · Ingegneria',
		shortName: 'Mesiano',
		subtitle: 'DICAM, DII · Via Mesiano 77',
		kind: 'uni',
		coordinates: { latitude: 46.06711, longitude: 11.13955 },
		radiusM: 420,
		maxStops: 4,
	},
	{
		id: 'centro',
		name: 'Polo di Città · Centro',
		shortName: 'Centro UNI',
		subtitle: 'Economia, Giurisprudenza, Sociologia, Lettere',
		kind: 'uni',
		coordinates: { latitude: 46.067, longitude: 11.1186 },
		radiusM: 340,
		maxStops: 5,
	},
	{
		id: 'medicina',
		name: 'Medicina · Palazzo Consolati',
		shortName: 'Medicina',
		subtitle: 'CISMed · Via S. Maria Maddalena',
		kind: 'uni',
		coordinates: { latitude: 46.0695, longitude: 11.1255 },
		radiusM: 330,
		maxStops: 5,
	},
	{
		id: 'buc',
		name: 'BUC · Biblioteca Universitaria',
		shortName: 'BUC',
		subtitle: 'Le Albere · Via Adalberto Libera',
		kind: 'uni',
		coordinates: { latitude: 46.0596, longitude: 11.1145 },
		radiusM: 480,
		maxStops: 4,
	},
];

export const stopsRankingFallback: Record<string, number> = {
	'25045': 1358,
	'20125': 1222,
	'25405': 1191,
	'21590': 933,
	'21545': 820,
	'21745': 716,
	'25030': 673,
	'21735': 665,
	'21595': 593,
	'21710': 535,
	'25055': 463,
	'21755': 445,
};
