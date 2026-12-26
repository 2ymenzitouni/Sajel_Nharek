import { Link } from 'expo-router';
import { Apple, CalendarDays, Dumbbell } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

type AppBottomNavProps = {
  activePage: 'calendar' | 'workout' | 'nutrition';
};

const COLORS = {
  background: '#111316',
  border: '#24272C',
  active: '#79C99A',
  inactive: '#8D929B',
};

export function AppBottomNav({ activePage }: AppBottomNavProps) {
  return (
    <View style={styles.nav}>
      <Link href="/" asChild>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activePage === 'calendar' }}
          style={styles.navItem}>
          <CalendarDays
            color={activePage === 'calendar' ? COLORS.active : COLORS.inactive}
            size={19}
          />
          <Text style={[styles.label, activePage === 'calendar' && styles.activeLabel]}>
            Calendar
          </Text>
        </Pressable>
      </Link>
      <Link href="/workout" asChild>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activePage === 'workout' }}
          style={styles.navItem}>
          <Dumbbell
            color={activePage === 'workout' ? COLORS.active : COLORS.inactive}
            size={19}
          />
          <Text style={[styles.label, activePage === 'workout' && styles.activeLabel]}>
            Workout
          </Text>
        </Pressable>
      </Link>
      <Link href="/nutrition" asChild>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: activePage === 'nutrition' }}
          style={styles.navItem}>
          <Apple
            color={activePage === 'nutrition' ? COLORS.active : COLORS.inactive}
            size={19}
          />
          <Text style={[styles.label, activePage === 'nutrition' && styles.activeLabel]}>
            Nutrition
          </Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  nav: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  navItem: {
    flex: 1,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  label: {
    color: COLORS.inactive,
    fontSize: 10,
    fontWeight: '500',
  },
  activeLabel: {
    color: COLORS.active,
    fontWeight: '600',
  },
});
