import { Code2, Monitor, Sparkles, Keyboard, Headphones, Building2, MessageCircle, MapPin, Hash, Camera, Music,
  Gamepad2, BookOpen, Leaf, Rocket, Coffee, Globe, Mountain, Newspaper, Trophy, GraduationCap, Briefcase } from "lucide-react";

const MAP = { code: Code2, monitor: Monitor, sparkles: Sparkles, keyboard: Keyboard, headphones: Headphones,
  building: Building2, message: MessageCircle, "map-pin": MapPin, hash: Hash, camera: Camera, music: Music,
  gamepad: Gamepad2, book: BookOpen, leaf: Leaf, rocket: Rocket, coffee: Coffee, globe: Globe,
  mountain: Mountain, newspaper: Newspaper, trophy: Trophy, "graduation-cap": GraduationCap, briefcase: Briefcase };

export const ICON_LABELS = {
  hash: "Hashtag", "map-pin": "Location pin", code: "Code brackets", building: "Buildings",
  globe: "Globe", mountain: "Mountains", newspaper: "News", message: "Discussion", camera: "Photography",
  monitor: "Monitor", keyboard: "Keyboard", headphones: "Headphones", music: "Music",
  gamepad: "Gaming", book: "Books", "graduation-cap": "Education", trophy: "Sports", briefcase: "Work",
  leaf: "Nature", rocket: "Rocket", coffee: "Coffee", sparkles: "Sparkles",
};
export const ICON_KEYS = Object.keys(ICON_LABELS);
export const COLOR_KEYS = ["#CCFF00", "#FFD84D", "#FF7A59", "#7FC8FF", "#C9A7FF", "#8FE3B0", "#FFB347", "#FF8FB1"];

export const CommunityIcon = ({ icon, color = "#CCFF00", size = 36 }) => {
  const Icon = MAP[icon] || Hash;
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-full border-2 border-[var(--k-edge)]"
      style={{ width: size, height: size, background: `${color}66` }}>
      <Icon size={size * 0.45} strokeWidth={2.4} />
    </span>
  );
};

export const Avatar = ({ name = "?", color = "#CCFF00", size = 36 }) => (
  <span className="inline-flex shrink-0 items-center justify-center rounded-full border-2 border-[var(--k-edge)] font-display font-black"
    style={{ width: size, height: size, background: color, color: "#111", fontSize: size * 0.42 }}>
    {name[0]?.toUpperCase()}
  </span>
);
