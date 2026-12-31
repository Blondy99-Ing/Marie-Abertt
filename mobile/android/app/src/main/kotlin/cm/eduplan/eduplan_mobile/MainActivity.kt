package cm.eduplan.eduplan_mobile

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // sans ce canal, Android afficherait les alertes sans bruit ni bandeau
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val alerts = NotificationChannel("alertes", "Alertes EduPlan", NotificationManager.IMPORTANCE_HIGH)
            alerts.description = "Emploi du temps, demandes, absences et messages"
            getSystemService(NotificationManager::class.java).createNotificationChannel(alerts)
        }
    }
}
