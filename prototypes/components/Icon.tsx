const paths = {
  search: "M11 4a7 7 0 1 1 0 14a7 7 0 0 1 0-14M16 16l4.5 4.5",
  close: "M6 6l12 12M18 6L6 18",
  back: "M15 5l-7 7l7 7",
  next: "M9 5l7 7l-7 7",
  down: "M6 9l6 6l6-6",
  expand: "M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7",
  filter: "M4 7h16M7 12h10M10 17h4",
  score: "M6 3h9l4 4v14H6zM9 11h7M9 14h7M9 17h7",
  info: "M12 4a8 8 0 1 1 0 16a8 8 0 0 1 0-16M12 11v5M12 8v.5",
  full: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  moon: "M19 14a8 8 0 1 1-9-10a6.5 6.5 0 0 0 9 10z",
  layers: "M12 4l8 4l-8 4l-8-4zM4 12l8 4l8-4M4 16l8 4l8-4",
};

export default function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      data-pz={`Icon.${name}`}
      className="icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
