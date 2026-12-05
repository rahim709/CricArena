// Presentation order only: keep team IDs, auction data and per-team colors unchanged.
export function prioritizeJaneradhar<T extends {id:string}>(teams:T[]):T[] {
  return [...teams.filter(team => team.id === 't6'), ...teams.filter(team => team.id !== 't6')];
}
