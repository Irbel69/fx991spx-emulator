// Token catalogue: display text and syntactic class for every token code.

export type TokClass =
  | 'digit'     // 0-9 . (and hex digits in Base-N)
  | 'var'       // A..F M x y, Ans, PreAns, matrix/vector names, constants
  | 'func'      // prefix function with opening paren: 'sin(' ...
  | 'open' | 'close' | 'comma' | 'colon'
  | 'binop'     // + - × ÷ etc.
  | 'neg'       // (−)
  | 'postfix'   // ² ³ ⁻¹ ! % ° r g, engineering symbols, dms
  | 'prefixop'  // d h b o (base prefixes), Not( etc. are funcs
  | 'rel'       // = < > ≤ ≥ ≠
  | 'cmd';      // ▶Simp, ▶r∠θ, ▶a+bi, conversion commands

export interface TokInfo { cls: TokClass; disp: string }

const T: Record<string, TokInfo> = {};
const def = (cls: TokClass, entries: Record<string, string>) => {
  for (const [k, d] of Object.entries(entries)) T[k] = { cls, disp: d };
};

def('digit', { '0': '0', '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7', '8': '8', '9': '9', '.': '.' });
def('var', {
  A: 'A', B: 'B', C: 'C', D: 'D', E: 'E', F: 'F', M: 'M', x: 'x', y: 'y', X: 'x', Y: 'y',
  'π': 'π', 'e': 'e', Ans: 'Ans', PreAns: 'PreAns', 'Ran#': 'Ran#', i: 'i',
  MatA: 'MatA', MatB: 'MatB', MatC: 'MatC', MatD: 'MatD', MatAns: 'MatAns',
  VctA: 'VctA', VctB: 'VctB', VctC: 'VctC', VctD: 'VctD', VctAns: 'VctAns',
  // hex digits in Base-N use A-F tokens (letters)
});
def('func', {
  'sin(': 'sen(', 'cos(': 'cos(', 'tan(': 'tan(',
  'asin(': 'sen⁻¹(', 'acos(': 'cos⁻¹(', 'atan(': 'tan⁻¹(',
  'sinh(': 'senh(', 'cosh(': 'cosh(', 'tanh(': 'tanh(',
  'asinh(': 'senh⁻¹(', 'acosh(': 'cosh⁻¹(', 'atanh(': 'tanh⁻¹(',
  'log(': 'log(', 'ln(': 'ln(', 'Abs(': 'Abs(', 'Pol(': 'Pol(', 'Rec(': 'Rec(',
  'Int(': 'Int(', 'Intg(': 'Intg(', 'RanInt#(': 'RanInt#(', 'GCD(': 'MCD(', 'LCM(': 'MCM(',
  'Rnd(': 'Rnd(', 'Conjg(': 'Conjg(', 'Arg(': 'Arg(', 'ReP(': 'ReP(', 'ImP(': 'ImP(',
  'Simp(': 'Simp(',
  'det(': 'Det(', 'Trn(': 'Trn(', 'Ide(': 'Identidad(', 'RREF(': 'RREF(', 'Ref(': 'Ref(',
  'Angle(': 'Ángulo(', 'UnitV(': 'VectUnit(', 'Cross(': 'Cross(',
  'Not(': 'Not(', 'Neg(': 'Neg(',
  'NormPD(': 'DNormalPD(', 'NormCD(': 'DNormalCD(', 'InvN(': 'InvNormal(',
  'BinPD(': 'DBinomPD(', 'BinCD(': 'DBinomCD(', 'PoisPD(': 'DPoissPD(', 'PoisCD(': 'DPoissCD(',
});
def('open', { '(': '(' });
def('close', { ')': ')' });
def('comma', { ',': ',' });
def('colon', { ':': ':' });
def('binop', {
  '+': '+', '-': '−', '×': '×', '÷': '÷', '÷R': '⌙',
  'nPr': 'P', 'nCr': 'C', '∠': '∠', '•': '•',
  'and': ' and ', 'or': ' or ', 'xor': ' xor ', 'xnor': ' xnor ',
});
def('neg', { neg: '−' });
def('postfix', {
  '²': '²', '³': '³', '⁻¹': '⁻¹', '!': '!', '%': '%',
  '°': '°', 'ʳ': 'ʳ', 'ᵍ': 'ᵍ', dms: '°',
  'eng:m': 'm', 'eng:μ': 'μ', 'eng:n': 'n', 'eng:p': 'p', 'eng:f': 'f',
  'eng:k': 'k', 'eng:M': 'M', 'eng:G': 'G', 'eng:T': 'T', 'eng:P': 'P', 'eng:E': 'E',
});
def('prefixop', { 'b:d': 'd', 'b:h': 'h', 'b:b': 'b', 'b:o': 'o' });
def('rel', { '=': '=', '<': '<', '>': '>', '≤': '≤', '≥': '≥', '≠': '≠' });
def('cmd', { '▶Simp': '▶Simp', '▶r∠θ': '▶r∠θ', '▶a+bi': '▶a+bi', '▶Dec': '▶Dec', '▶Hex': '▶Hex', '▶Bin': '▶Bin', '▶Oct': '▶Oct' });

/** Scientific constants (CONST menu) — CODATA values as used by the calculator */
export const CONSTANTS: { code: string; disp: string; name: string; value: number }[] = [
  { code: 'c:mp', disp: 'mₚ', name: 'masa del protón', value: 1.67262192369e-27 },
  { code: 'c:mn', disp: 'mₙ', name: 'masa del neutrón', value: 1.67492749804e-27 },
  { code: 'c:me', disp: 'mₑ', name: 'masa del electrón', value: 9.1093837015e-31 },
  { code: 'c:mμ', disp: 'mμ', name: 'masa del muón', value: 1.883531627e-28 },
  { code: 'c:a0', disp: 'a₀', name: 'radio de Bohr', value: 5.29177210903e-11 },
  { code: 'c:h', disp: 'h', name: 'constante de Planck', value: 6.62607015e-34 },
  { code: 'c:μN', disp: 'μN', name: 'magnetón nuclear', value: 5.0507837461e-27 },
  { code: 'c:μB', disp: 'μB', name: 'magnetón de Bohr', value: 9.2740100783e-24 },
  { code: 'c:ħ', disp: 'ħ', name: 'cte. de Planck reducida', value: 1.054571817e-34 },
  { code: 'c:α', disp: 'α', name: 'cte. de estructura fina', value: 7.2973525693e-3 },
  { code: 'c:re', disp: 'rₑ', name: 'radio clásico del electrón', value: 2.8179403262e-15 },
  { code: 'c:λc', disp: 'λc', name: 'longitud de onda Compton', value: 2.42631023867e-12 },
  { code: 'c:γp', disp: 'γₚ', name: 'razón giromagnética protón', value: 2.6752218744e8 },
  { code: 'c:λcp', disp: 'λcₚ', name: 'long. onda Compton protón', value: 1.32140985539e-15 },
  { code: 'c:λcn', disp: 'λcₙ', name: 'long. onda Compton neutrón', value: 1.31959090581e-15 },
  { code: 'c:R∞', disp: 'R∞', name: 'constante de Rydberg', value: 10973731.568160 },
  { code: 'c:u', disp: 'u', name: 'unidad de masa atómica', value: 1.66053906660e-27 },
  { code: 'c:μp', disp: 'μₚ', name: 'momento magnético protón', value: 1.41060679736e-26 },
  { code: 'c:μe', disp: 'μₑ', name: 'momento magnético electrón', value: -9.2847647043e-24 },
  { code: 'c:μn', disp: 'μₙ', name: 'momento magnético neutrón', value: -9.6623651e-27 },
  { code: 'c:μμ', disp: 'μμ', name: 'momento magnético muón', value: -4.49044830e-26 },
  { code: 'c:F', disp: 'F', name: 'constante de Faraday', value: 96485.33212 },
  { code: 'c:e', disp: 'e', name: 'carga elemental', value: 1.602176634e-19 },
  { code: 'c:NA', disp: 'Nᴀ', name: 'número de Avogadro', value: 6.02214076e23 },
  { code: 'c:k', disp: 'k', name: 'constante de Boltzmann', value: 1.380649e-23 },
  { code: 'c:Vm', disp: 'Vm', name: 'volumen molar gas ideal', value: 22.71095464e-3 },
  { code: 'c:R', disp: 'R', name: 'constante molar de los gases', value: 8.314462618 },
  { code: 'c:c0', disp: 'C₀', name: 'velocidad de la luz', value: 299792458 },
  { code: 'c:C1', disp: 'C₁', name: '1ª cte. de radiación', value: 3.741771852e-16 },
  { code: 'c:C2', disp: 'C₂', name: '2ª cte. de radiación', value: 1.438776877e-2 },
  { code: 'c:σ', disp: 'σ', name: 'cte. de Stefan-Boltzmann', value: 5.670374419e-8 },
  { code: 'c:ε0', disp: 'ε₀', name: 'permitividad eléctrica', value: 8.8541878128e-12 },
  { code: 'c:μ0', disp: 'μ₀', name: 'permeabilidad magnética', value: 1.25663706212e-6 },
  { code: 'c:Φ0', disp: 'Φ₀', name: 'cuanto de flujo magnético', value: 2.067833848e-15 },
  { code: 'c:g', disp: 'g', name: 'aceleración de la gravedad', value: 9.80665 },
  { code: 'c:G0', disp: 'G₀', name: 'cuanto de conductancia', value: 7.748091729e-5 },
  { code: 'c:Z0', disp: 'Z₀', name: 'impedancia del vacío', value: 376.730313668 },
  { code: 'c:t', disp: 't', name: 'temperatura Celsius', value: 273.15 },
  { code: 'c:G', disp: 'G', name: 'constante gravitatoria', value: 6.67430e-11 },
  { code: 'c:atm', disp: 'atm', name: 'atmósfera estándar', value: 101325 },
];
for (const c of CONSTANTS) T[c.code] = { cls: 'var', disp: c.disp };

/** Unit conversions (CONV menu). value = factor; for temperature use special code */
export const CONVERSIONS: { code: string; disp: string; group: string; f: (x: number) => number }[] = [];
const conv = (group: string, a: string, b: string, k: number) => {
  CONVERSIONS.push({ code: `cv:${a}▶${b}`, disp: `${a}▶${b}`, group, f: x => x * k });
  CONVERSIONS.push({ code: `cv:${b}▶${a}`, disp: `${b}▶${a}`, group, f: x => x / k });
};
conv('Longitud', 'in', 'cm', 2.54);
conv('Longitud', 'ft', 'm', 0.3048);
conv('Longitud', 'yd', 'm', 0.9144);
conv('Longitud', 'mile', 'km', 1.609344);
conv('Longitud', 'n mile', 'm', 1852);
conv('Longitud', 'pc', 'km', 3.0856775814913673e13);
conv('Área', 'acre', 'm²', 4046.8564224);
conv('Volumen', 'gal (US)', 'L', 3.785411784);
conv('Volumen', 'gal (UK)', 'L', 4.54609);
conv('Velocidad', 'km/h', 'm/s', 1 / 3.6);
conv('Masa', 'oz', 'g', 28.349523125);
conv('Masa', 'lb', 'kg', 0.45359237);
conv('Presión', 'atm', 'Pa', 101325);
conv('Presión', 'mmHg', 'Pa', 133.322387415);
conv('Presión', 'kgf/cm²', 'Pa', 98066.5);
conv('Presión', 'lbf/in²', 'kPa', 6.894757293168);
conv('Energía', 'kgf·m', 'J', 9.80665);
conv('Energía', 'J', 'cal', 1 / 4.184);
conv('Potencia', 'hp', 'kW', 0.74569987158227);
conv('Fuerza', 'kgf', 'N', 9.80665);
CONVERSIONS.push({ code: 'cv:°F▶°C', disp: '°F▶°C', group: 'Temperatura', f: x => (x - 32) / 1.8 });
CONVERSIONS.push({ code: 'cv:°C▶°F', disp: '°C▶°F', group: 'Temperatura', f: x => x * 1.8 + 32 });
for (const c of CONVERSIONS) T[c.code] = { cls: 'postfix', disp: c.disp };

export function info(v: string): TokInfo {
  const t = T[v];
  if (!t) throw new Error('unknown token ' + v);
  return t;
}
export function tokDisp(v: string): string { return T[v]?.disp ?? v; }
export function hasTok(v: string) { return v in T; }
export function registerToken(code: string, cls: TokClass, disp: string) { T[code] = { cls, disp }; }
