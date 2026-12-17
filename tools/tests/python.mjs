// Interpréteur Python des tests Node : variable PYTHON, sinon « python » sous Windows (pas de python3 par défaut), sinon « python3 ».
export const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
