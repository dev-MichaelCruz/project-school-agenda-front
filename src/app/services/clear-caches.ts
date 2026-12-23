import { Injectable, inject } from '@angular/core';
import { ClassroomsService } from './classrooms/classrooms.service';
import { FamilyService } from './family/family.service';
import { NotesService } from './notes/notes.service';
import { StudentsService } from './students/students.service';
import { TeachersService } from './teachers/teachers.service';

/**
 * Invalida os caches compartilhados dos services de domínio. Chamado no
 * logout e em sessões expiradas (401), para que o próximo usuário não
 * enxergue dados do usuário anterior nem cache obsoleto do seu próprio.
 */
@Injectable({ providedIn: 'root' })
export class ClearCachesService {
  private readonly classrooms = inject(ClassroomsService);
  private readonly family = inject(FamilyService);
  private readonly notes = inject(NotesService);
  private readonly students = inject(StudentsService);
  private readonly teachers = inject(TeachersService);

  clear(): void {
    this.students.clearCache();
    this.classrooms.clearCache();
    this.family.clearCache();
    this.teachers.clearCache();
    this.notes.clearCache();
  }
}

