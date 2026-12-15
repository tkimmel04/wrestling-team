import { StyleSheet, Text, View } from "react-native";

export default function Index() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Wrestling Team</Text>
      <Text style={styles.subtitle}>Team schedules, rosters, and wrestler updates.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#f7f8fa",
  },
  title: { fontSize: 28, fontWeight: "700", color: "#18212e" },
  subtitle: { marginTop: 12, fontSize: 16, color: "#475569", textAlign: "center" },
});
