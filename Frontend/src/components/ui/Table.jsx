/**
 * Table primitives
 *
 * USAGE: Selalu bungkus <Table> dengan <div className="overflow-x-auto">
 * di dalam komponen halaman agar tabel dapat di-scroll horizontal
 * pada viewport sempit.
 *
 * Contoh:
 *   <Card>
 *     <div className="overflow-x-auto">
 *       <Table>...</Table>
 *     </div>
 *   </Card>
 *
 * // PENDING: pola tabel mobile (card list) belum divalidasi dari desain
 */

function Table({ children, className = '' }) {
  return (
    <table className={`w-full border-collapse ${className}`.trim()}>
      {children}
    </table>
  );
}

function TableHead({ children, className = '' }) {
  return (
    <thead className={className || undefined}>
      {children}
    </thead>
  );
}

function TableBody({ children, className = '' }) {
  return (
    <tbody className={className || undefined}>
      {children}
    </tbody>
  );
}

function TableRow({ children, className = '' }) {
  return (
    <tr className={`border-b border-border last:border-b-0 ${className}`.trim()}>
      {children}
    </tr>
  );
}

function TableHeaderCell({ children, className = '' }) {
  return (
    <th className={`bg-surface text-[13px] font-medium text-text-primary py-[10px] px-4 text-left ${className}`.trim()}>
      {children}
    </th>
  );
}

function TableCell({ children, className = '' }) {
  return (
    <td className={`text-[13px] text-text-primary py-3 px-4 ${className}`.trim()}>
      {children}
    </td>
  );
}

export { Table, TableHead, TableBody, TableRow, TableHeaderCell, TableCell };
