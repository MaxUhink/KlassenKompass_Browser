package de.nachtlogger.data

import android.content.Context
import androidx.room.*

object EventType {
    const val SNORE = "SNORE"
    const val QUIET_GAP = "QUIET_GAP"
}

@Entity(tableName = "sessions")
data class SessionEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val startEpochMs: Long,
    val endEpochMs: Long,
    val manual: Boolean,
    /** Kalibrier-Offset (dB), der während dieser Sitzung galt: kalibriert = dBFS + Offset */
    val levelOffsetDb: Double,
    val ambientNoiseDbFs: Double,
    val snoreThresholdOffsetDb: Double,
    val audioInput: String,
    val sleepStartEpochMs: Long? = null,
    val sleepEndEpochMs: Long? = null,
    val sleepMinutes: Long? = null,
    val spo2Count: Int? = null,
    val minSpo2Percent: Double? = null,
    val avgSpo2Percent: Double? = null,
    val healthStatus: String = ""
)

@Entity(
    tableName = "events",
    foreignKeys = [ForeignKey(
        entity = SessionEntity::class,
        parentColumns = ["id"],
        childColumns = ["sessionId"],
        onDelete = ForeignKey.CASCADE
    )],
    indices = [Index("sessionId")]
)
data class EventEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val sessionId: Long,
    val eventType: String,
    val startEpochMs: Long,
    val endEpochMs: Long,
    val durationMs: Long,
    val peakDbFs: Double,
    val meanDbFs: Double,
    val noiseFloorDbFs: Double
)

@Dao
interface SessionDao {
    @Insert fun insert(s: SessionEntity): Long
    @Update fun update(s: SessionEntity)
    @Query("SELECT * FROM sessions ORDER BY startEpochMs DESC") fun all(): List<SessionEntity>
    @Query("SELECT * FROM sessions WHERE id = :id") fun get(id: Long): SessionEntity?
    @Query("UPDATE sessions SET endEpochMs = :end WHERE id = :id") fun setEnd(id: Long, end: Long)
    @Query("DELETE FROM sessions WHERE id = :id") fun delete(id: Long)
    @Query("SELECT * FROM sessions ORDER BY startEpochMs DESC LIMIT 1") fun latest(): SessionEntity?
}

@Dao
interface EventDao {
    @Insert fun insert(e: EventEntity): Long
    @Query("SELECT * FROM events WHERE sessionId = :sessionId ORDER BY startEpochMs ASC")
    fun forSession(sessionId: Long): List<EventEntity>
}

@Database(entities = [SessionEntity::class, EventEntity::class], version = 1, exportSchema = false)
abstract class AppDatabase : RoomDatabase() {
    abstract fun sessionDao(): SessionDao
    abstract fun eventDao(): EventDao

    companion object {
        @Volatile private var instance: AppDatabase? = null
        fun get(context: Context): AppDatabase = instance ?: synchronized(this) {
            instance ?: Room.databaseBuilder(context.applicationContext, AppDatabase::class.java, "nachtlogger.db")
                .fallbackToDestructiveMigration()
                .build().also { instance = it }
        }
    }
}
