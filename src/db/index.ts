import Dexie, { type EntityTable } from 'dexie'

// Types
export interface Student {
  id?: number
  classId: number
  number: number
  firstName: string
  lastName: string
  gender: 'male' | 'female' | 'diverse'
  performanceLevel: 'low' | 'medium' | 'high'
  selectionWeight: number
  createdAt: Date
  updatedAt: Date
}

export interface SchoolClass {
  id?: number
  name: string
  schoolYear: string
  createdAt: Date
  updatedAt: Date
}

export interface SeatingRule {
  id?: number
  classId: number
  type: 'fixed' | 'exclusion'
  studentId: number
  // For fixed: table and seat position
  tableNumber?: number
  seatNumber?: number
  // For exclusion: the other student
  excludedStudentId?: number
  createdAt: Date
}

export interface SeatingPlan {
  id?: number
  classId: number
  name: string
  rows: number
  columns: number
  seatsPerTable: number
  mode: 'random' | 'performanceHeterogeneous' | 'performanceHomogeneous' | 'genderHeterogeneous'
  assignments: SeatingAssignment[]
  createdAt: Date
}

export interface SeatingAssignment {
  studentId: number
  tableNumber: number
  seatNumber: number
}

export interface SeatingHistory {
  id?: number
  classId: number
  studentId: number
  tableNumber: number
  seatNumber: number
  planId: number
  createdAt: Date
}

export interface StudentGroup {
  id?: number
  classId: number
  name: string
  memberIds: number[]
  createdAt: Date
}

export interface GroupSet {
  id?: number
  classId: number
  name: string
  groupIds: number[]
  mode: 'manual' | 'byCount' | 'bySize' | 'byPerformance'
  createdAt: Date
}

export interface SelectionEntry {
  id?: number
  classId: number
  studentId: number
  hint: string
  protocolNumber: number
  createdAt: Date
}

export interface SelectionProtocol {
  id?: number
  classId: number
  entries: number[]
  createdAt: Date
}

// Database class
class KlassenKompassDB extends Dexie {
  classes!: EntityTable<SchoolClass, 'id'>
  students!: EntityTable<Student, 'id'>
  seatingRules!: EntityTable<SeatingRule, 'id'>
  seatingPlans!: EntityTable<SeatingPlan, 'id'>
  seatingHistory!: EntityTable<SeatingHistory, 'id'>
  groups!: EntityTable<StudentGroup, 'id'>
  groupSets!: EntityTable<GroupSet, 'id'>
  selectionEntries!: EntityTable<SelectionEntry, 'id'>
  selectionProtocols!: EntityTable<SelectionProtocol, 'id'>

  constructor() {
    super('KlassenKompassDB')

    this.version(1).stores({
      classes: '++id, name, schoolYear, createdAt',
      students: '++id, classId, number, firstName, lastName, gender, performanceLevel, selectionWeight, createdAt',
      seatingRules: '++id, classId, type, studentId, excludedStudentId',
      seatingPlans: '++id, classId, name, mode, createdAt',
      seatingHistory: '++id, classId, studentId, planId, createdAt',
      groups: '++id, classId, name, createdAt',
      groupSets: '++id, classId, name, mode, createdAt',
      selectionEntries: '++id, classId, studentId, createdAt',
      selectionProtocols: '++id, classId, createdAt'
    })
  }
}

export const db = new KlassenKompassDB()

// Helper functions
export async function deleteClassWithData(classId: number): Promise<void> {
  await db.transaction('rw', [
    db.classes,
    db.students,
    db.seatingRules,
    db.seatingPlans,
    db.seatingHistory,
    db.groups,
    db.groupSets,
    db.selectionEntries,
    db.selectionProtocols
  ], async () => {
    await db.students.where('classId').equals(classId).delete()
    await db.seatingRules.where('classId').equals(classId).delete()
    await db.seatingPlans.where('classId').equals(classId).delete()
    await db.seatingHistory.where('classId').equals(classId).delete()
    await db.groups.where('classId').equals(classId).delete()
    await db.groupSets.where('classId').equals(classId).delete()
    await db.selectionEntries.where('classId').equals(classId).delete()
    await db.selectionProtocols.where('classId').equals(classId).delete()
    await db.classes.delete(classId)
  })
}

export async function deleteAllData(): Promise<void> {
  await db.transaction('rw', [
    db.classes,
    db.students,
    db.seatingRules,
    db.seatingPlans,
    db.seatingHistory,
    db.groups,
    db.groupSets,
    db.selectionEntries,
    db.selectionProtocols
  ], async () => {
    await db.classes.clear()
    await db.students.clear()
    await db.seatingRules.clear()
    await db.seatingPlans.clear()
    await db.seatingHistory.clear()
    await db.groups.clear()
    await db.groupSets.clear()
    await db.selectionEntries.clear()
    await db.selectionProtocols.clear()
  })
}

export async function getStudentsByClass(classId: number): Promise<Student[]> {
  return db.students.where('classId').equals(classId).sortBy('number')
}

export async function getSeatingRulesByClass(classId: number): Promise<SeatingRule[]> {
  return db.seatingRules.where('classId').equals(classId).toArray()
}

export async function getSeatingPlansByClass(classId: number): Promise<SeatingPlan[]> {
  return db.seatingPlans.where('classId').equals(classId).reverse().sortBy('createdAt')
}

export async function getSeatingHistoryByClass(classId: number): Promise<SeatingHistory[]> {
  return db.seatingHistory.where('classId').equals(classId).toArray()
}

export async function getGroupsByClass(classId: number): Promise<StudentGroup[]> {
  return db.groups.where('classId').equals(classId).toArray()
}

export async function getGroupSetsByClass(classId: number): Promise<GroupSet[]> {
  return db.groupSets.where('classId').equals(classId).reverse().sortBy('createdAt')
}

export async function getSelectionEntriesByClass(classId: number): Promise<SelectionEntry[]> {
  return db.selectionEntries.where('classId').equals(classId).reverse().sortBy('createdAt')
}
