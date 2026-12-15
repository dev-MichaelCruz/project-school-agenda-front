import { Classroom } from './classrooms.dto';
import { Student } from './students.dto';

/**
 * Item selecionável na tela de seleção de aluno:
 * um Student real (role responsável) ou uma Classroom
 * (professor escolhendo a turma diretamente).
 */
export type SelectableAluno = Student | Classroom;