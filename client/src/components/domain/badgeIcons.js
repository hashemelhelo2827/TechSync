// The icon for each badge, keyed by the file name in badges.icon_url (components/domain/BadgeMedal.jsx, D-068).
import {
  Award, BadgeCheck, Car, Crown, Drill, Feather, Flame, Footprints, Gauge, Gem, Hammer, Handshake, Heart, Landmark, Medal,
  Rocket, Shield, Ship, ShoppingCart, Sparkles, Star, Target, ThumbsUp, Timer, Trophy, Truck, Warehouse, Wrench, Zap,
} from 'lucide-react'

export const ICONS = {
  'first-step': Footprints, 'prime-patron': ShoppingCart, 'fair-reviewer': Feather, 'asset-guardian': Car,
  'trusted-client': Handshake, 'royal-champion': Crown,
  'verified-pro': BadgeCheck, 'master-fixer': Wrench, 'on-time-champ': Timer, 'versatile-hand': Drill,
  'five-star-expert': Star, 'legendary-tech': Trophy,
  'certified-vendor': Award, 'rapid-dispatch': Truck, 'inventory-titan': Warehouse, 'bulk-fulfiller': Ship,
  'trusted-partner': Handshake, 'supply-tycoon': Landmark,
  // spare icons for badges staff add in the rule builder (D-070); badges.icon_url is unique, so each is used once
  gem: Gem, zap: Zap, rocket: Rocket, heart: Heart, flame: Flame, target: Target, shield: Shield, medal: Medal,
  sparkles: Sparkles, 'thumbs-up': ThumbsUp, hammer: Hammer, gauge: Gauge,
}

// Every icon a badge can use, as the icon_url the server stores.
export const BADGE_ICONS = Object.keys(ICONS).map((slug) => `/badges/${slug}.svg`)

