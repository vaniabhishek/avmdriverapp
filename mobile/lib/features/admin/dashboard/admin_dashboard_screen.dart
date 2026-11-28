import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/ist_formatter.dart';
import '../../../core/widgets/school_branding.dart';

class AdminDashboardBody extends StatefulWidget {
  const AdminDashboardBody({super.key});

  @override
  State<AdminDashboardBody> createState() => _AdminDashboardBodyState();
}

class _AdminDashboardBodyState extends State<AdminDashboardBody> {
  late Future<Map<String, dynamic>> _dashboardFuture;

  @override
  void initState() {
    super.initState();
    _dashboardFuture = _loadDashboard();
  }

  Future<Map<String, dynamic>> _loadDashboard() async {
    final res = await ApiClient.dio.get<Map<String, dynamic>>('/reports/dashboard');
    return (res.data?['data'] as Map<String, dynamic>?) ?? {};
  }

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: () async {
        setState(() => _dashboardFuture = _loadDashboard());
        await _dashboardFuture;
      },
      child: FutureBuilder<Map<String, dynamic>>(
        future: _dashboardFuture,
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            return ListView(
              padding: const EdgeInsets.all(24),
              children: [
                Text(ApiClient.extractErrorMessage(snapshot.error!), textAlign: TextAlign.center),
                const SizedBox(height: 12),
                ElevatedButton(
                  onPressed: () => setState(() => _dashboardFuture = _loadDashboard()),
                  child: const Text('Retry'),
                ),
              ],
            );
          }

          final data = snapshot.data ?? {};
          final kpis = (data['kpis'] as Map<String, dynamic>?) ?? {};
          final charts = (data['charts'] as Map<String, dynamic>?) ?? {};
          final monthlySeries = (charts['monthlyExpenses'] as List<dynamic>? ?? [])
              .cast<Map<String, dynamic>>();
          final vehicleSeries = (charts['vehicleExpenses'] as List<dynamic>? ?? [])
              .cast<Map<String, dynamic>>();
          final entriesSeries = (charts['entriesOverTime'] as List<dynamic>? ?? [])
              .cast<Map<String, dynamic>>();
          final sections = (data['sections'] as Map<String, dynamic>?) ?? {};
          final recentTx = (sections['recentTransactions'] as List<dynamic>? ?? [])
              .cast<Map<String, dynamic>>();
          final flagged = (sections['flaggedTransactions'] as List<dynamic>? ?? [])
              .cast<Map<String, dynamic>>();
          final vehicleSummaries = (sections['vehicleSummaries'] as List<dynamic>? ?? [])
              .cast<Map<String, dynamic>>();
          final recentActivity = (sections['recentAdminActivity'] as List<dynamic>? ?? [])
              .cast<Map<String, dynamic>>();

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              const Text(
                'Monthly & Fleet Overview',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 12),
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                crossAxisSpacing: 10,
                mainAxisSpacing: 10,
                childAspectRatio: 1.55,
                children: [
                  _KpiCard(title: 'Total Vehicles', value: '${kpis['totalVehicles'] ?? 0}', icon: Icons.directions_bus),
                  _KpiCard(title: 'Active Vehicles', value: '${kpis['activeVehicles'] ?? 0}', icon: Icons.check_circle_outline),
                  _KpiCard(title: 'Active Drivers', value: '${kpis['totalDrivers'] ?? 0}', icon: Icons.people_outline),
                  _KpiCard(title: "Today's Entries", value: '${kpis['todaysEntries'] ?? 0}', icon: Icons.today),
                  _KpiCard(
                    title: 'Monthly Expense',
                    value: IstFormatter.formatInr((kpis['monthlyFuelExpensesInr'] as num?) ?? 0),
                    icon: Icons.currency_rupee,
                  ),
                  _KpiCard(
                    title: 'Total Litres',
                    value: '${((kpis['totalFuelLitres'] as num?) ?? 0).toStringAsFixed(1)} L',
                    icon: Icons.local_gas_station,
                  ),
                ],
              ),
              const SizedBox(height: 10),
              _KpiCard(
                title: 'Flagged Transactions (Requires Review)',
                value: '${kpis['flaggedTransactions'] ?? 0}',
                icon: Icons.flag_outlined,
                highlightColor: AppColors.warningAmber,
              ),

              if (monthlySeries.isNotEmpty) ...[
                const SizedBox(height: 18),
                const Text('Monthly Fuel Expenses (₹)', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                _BarChartCard(
                  items: monthlySeries,
                  labelKey: 'month',
                  valueKey: 'amountInr',
                  barColor: AppColors.primaryBlue,
                ),
              ],

              if (vehicleSeries.isNotEmpty) ...[
                const SizedBox(height: 18),
                const Text('Vehicle-wise Fuel Expenses (₹)', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                _BarChartCard(
                  items: vehicleSeries,
                  labelKey: 'vehicleName',
                  valueKey: 'amountInr',
                  barColor: AppColors.schoolYellow,
                ),
                const SizedBox(height: 18),
                const Text('Vehicle-wise Fuel Consumption (Litres)', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                _BarChartCard(
                  items: vehicleSeries,
                  labelKey: 'vehicleName',
                  valueKey: 'litres',
                  barColor: AppColors.successGreen,
                ),
              ],

              if (entriesSeries.isNotEmpty) ...[
                const SizedBox(height: 18),
                const Text('Fuel Entries Over Time', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                _EntriesLineChartCard(items: entriesSeries),
              ],

              const SizedBox(height: 18),
              const Text('Recent Fuel Transactions', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              if (recentTx.isEmpty)
                const Card(child: Padding(padding: EdgeInsets.all(16), child: Text('No fuel transactions yet.')))
              else
                ...recentTx.map(
                  (tx) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Card(
                      child: ListTile(
                        title: Text('${tx['vehicle_name']} • ${tx['driver_name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${tx['fuelDateDisplay']} • ${tx['fuel_quantity_litres']} L'),
                        trailing: Text(
                          IstFormatter.formatInr(double.tryParse(tx['fuel_amount_inr'].toString()) ?? 0),
                          style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.primaryBlue),
                        ),
                      ),
                    ),
                  ),
                ),

              const SizedBox(height: 16),
              const Text('Open Flagged Alerts', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
              const SizedBox(height: 8),
              if (flagged.isEmpty)
                const Card(child: Padding(padding: EdgeInsets.all(16), child: Text('No open flagged entries.')))
              else
                ...flagged.map(
                  (item) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Card(
                      child: ListTile(
                        leading: const Icon(Icons.flag, color: AppColors.warningAmber),
                        title: Text('${item['vehicle_name']} • ${item['display_label']}'),
                        subtitle: Text(item['description'] as String? ?? ''),
                      ),
                    ),
                  ),
                ),

              if (vehicleSummaries.isNotEmpty) ...[
                const SizedBox(height: 16),
                const Text('Vehicle-wise Monthly Summary', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                ...vehicleSummaries.map(
                  (v) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Card(
                      child: ListTile(
                        title: Text(v['vehicle_name'] as String, style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${v['tx_count']} entries • ${double.tryParse(v['total_litres'].toString())?.toStringAsFixed(1) ?? '0'} L'),
                        trailing: Text(
                          IstFormatter.formatInr(double.tryParse(v['total_amount'].toString()) ?? 0),
                          style: const TextStyle(fontWeight: FontWeight.w800, color: AppColors.primaryBlue),
                        ),
                      ),
                    ),
                  ),
                ),
              ],

              if (recentActivity.isNotEmpty) ...[
                const SizedBox(height: 16),
                const Text('Recent Administrative Activity', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                ...recentActivity.map(
                  (a) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Card(
                      child: ListTile(
                        dense: true,
                        leading: const Icon(Icons.history_edu, color: AppColors.primaryBlue, size: 20),
                        title: Text(a['action'] as String? ?? '', style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${a['actor_label']} • ${a['entity_type']}'),
                      ),
                    ),
                  ),
                ),
              ],
            ],
          );
        },
      ),
    );
  }
}

class _BarChartCard extends StatelessWidget {
  final List<Map<String, dynamic>> items;
  final String labelKey;
  final String valueKey;
  final Color barColor;

  const _BarChartCard({
    required this.items,
    required this.labelKey,
    required this.valueKey,
    required this.barColor,
  });

  @override
  Widget build(BuildContext context) {
    final values = items.map((e) => (e[valueKey] as num?)?.toDouble() ?? 0).toList();
    final maxVal = values.fold<double>(0, (prev, v) => v > prev ? v : prev);
    final ceiling = maxVal <= 0 ? 100.0 : maxVal * 1.2;

    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 16, 12, 10),
        child: SizedBox(
          height: 170,
          child: BarChart(
            BarChartData(
              maxY: ceiling,
              borderData: FlBorderData(show: false),
              gridData: const FlGridData(show: true, drawVerticalLine: false),
              titlesData: FlTitlesData(
                topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                leftTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                bottomTitles: AxisTitles(
                  sideTitles: SideTitles(
                    showTitles: true,
                    getTitlesWidget: (val, _) {
                      final idx = val.toInt();
                      if (idx < 0 || idx >= items.length) return const SizedBox.shrink();
                      final raw = items[idx][labelKey]?.toString() ?? '';
                      final shortLabel = raw.length > 6 ? raw.substring(raw.length - 5) : raw;
                      return Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text(shortLabel, style: const TextStyle(fontSize: 10)),
                      );
                    },
                  ),
                ),
              ),
              barGroups: List.generate(
                items.length,
                (i) => BarChartGroupData(
                  x: i,
                  barRods: [
                    BarChartRodData(
                      toY: values[i],
                      color: barColor,
                      width: 14,
                      borderRadius: BorderRadius.circular(4),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _EntriesLineChartCard extends StatelessWidget {
  final List<Map<String, dynamic>> items;

  const _EntriesLineChartCard({required this.items});

  @override
  Widget build(BuildContext context) {
    final spots = List.generate(
      items.length,
      (i) => FlSpot(i.toDouble(), (items[i]['count'] as num?)?.toDouble() ?? 0),
    );
    return Card(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 16, 16, 10),
        child: SizedBox(
          height: 140,
          child: LineChart(
            LineChartData(
              borderData: FlBorderData(show: false),
              gridData: const FlGridData(show: true, drawVerticalLine: false),
              titlesData: const FlTitlesData(
                topTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
                rightTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
                bottomTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
              ),
              lineBarsData: [
                LineChartBarData(
                  spots: spots,
                  isCurved: true,
                  color: AppColors.primaryBlue,
                  barWidth: 3,
                  dotData: const FlDotData(show: true),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class AdminDashboardScreen extends StatelessWidget {
  const AdminDashboardScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Row(
          children: [
            SchoolLogoWidget(size: 32),
            SizedBox(width: 10),
            Text('Admin Dashboard'),
          ],
        ),
      ),
      body: const AdminDashboardBody(),
    );
  }
}

class _KpiCard extends StatelessWidget {
  final String title;
  final String value;
  final IconData icon;
  final Color highlightColor;

  const _KpiCard({
    required this.title,
    required this.value,
    required this.icon,
    this.highlightColor = AppColors.primaryBlue,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Row(
              children: [
                Icon(icon, size: 18, color: highlightColor),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12, color: AppColors.mutedText, fontWeight: FontWeight.w600),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: highlightColor),
            ),
          ],
        ),
      ),
    );
  }
}
