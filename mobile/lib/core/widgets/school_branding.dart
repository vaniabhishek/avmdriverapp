import 'package:flutter/material.dart';
import '../config/app_config.dart';
import '../constants/app_colors.dart';

class SchoolLogoWidget extends StatelessWidget {
  final double size;

  const SchoolLogoWidget({super.key, this.size = 72});

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: Image.asset(
        AppConfig.logoAssetPath,
        width: size,
        height: size,
        fit: BoxFit.contain,
      ),
    );
  }
}

class SyncStatusBadge extends StatelessWidget {
  final String label;
  final Color textColor;
  final Color backgroundColor;
  final IconData icon;

  const SyncStatusBadge({
    super.key,
    required this.label,
    required this.textColor,
    required this.backgroundColor,
    required this.icon,
  });

  factory SyncStatusBadge.fromStatus(String status) {
    switch (status) {
      case 'SYNCED_SUCCESSFULLY':
        return const SyncStatusBadge(
          label: 'Synced Successfully',
          textColor: AppColors.successGreen,
          backgroundColor: AppColors.successBg,
          icon: Icons.check_circle_outline,
        );
      case 'PENDING_SYNC':
        return const SyncStatusBadge(
          label: 'Pending Sync',
          textColor: AppColors.warningAmber,
          backgroundColor: AppColors.warningBg,
          icon: Icons.cloud_upload_outlined,
        );
      case 'SYNC_FAILED':
        return const SyncStatusBadge(
          label: 'Sync Failed',
          textColor: AppColors.errorRed,
          backgroundColor: AppColors.errorBg,
          icon: Icons.error_outline,
        );
      default:
        return const SyncStatusBadge(
          label: 'Saved Locally',
          textColor: AppColors.warningAmber,
          backgroundColor: AppColors.warningBg,
          icon: Icons.save_outlined,
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 15, color: textColor),
          const SizedBox(width: 5),
          Text(
            label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: textColor,
            ),
          ),
        ],
      ),
    );
  }
}
