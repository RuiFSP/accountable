interface Props {
  /** What the page will be called once its report is built. */
  title: string;
  /** What the report will show, in plain business English. */
  willShow: string;
}

/**
 * The panel a page still to come carries until its report is built: the
 * heading the tab promises and the one line saying what is coming, so the
 * copy lives in one place.
 */
export default function ReportPlaceholder({ title, willShow }: Props) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      <p>Coming soon: {willShow}</p>
    </section>
  );
}
