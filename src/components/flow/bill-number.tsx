/** The bill number in a header, stamped in red like the serial of a bill book. */
export function BillNumber({ billNo, label }: { billNo: string; label: string }) {
  return (
    <p className="num px-2 text-title font-semibold text-stamp on-night:text-stamp-night">
      <span className="sr-only">{label}</span>
      <span aria-hidden>{billNo}</span>
    </p>
  );
}
