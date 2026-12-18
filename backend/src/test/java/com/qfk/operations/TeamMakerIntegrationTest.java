package com.qfk.operations;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties={"spring.datasource.url=${QFK_TEST_DATABASE_URL:jdbc:postgresql://localhost:5432/qfk_test}","spring.datasource.username=qfk_test","spring.datasource.password=qfk_test","qfk.mail-enabled=false"})
@AutoConfigureMockMvc @Transactional
@EnabledIfEnvironmentVariable(named="QFK_TEST_DATABASE_URL",matches=".+")
class TeamMakerIntegrationTest {
 @Autowired MockMvc mvc;@Autowired JdbcTemplate db;@Autowired ObjectMapper json;
 UUID userId,memberId;
 @BeforeEach void fixture(){userId=UUID.randomUUID();memberId=UUID.randomUUID();db.update("INSERT INTO members(id,full_name,joined_on) VALUES(?,'Organiser',current_date)",memberId);db.update("INSERT INTO user_accounts(id,member_id,email,password_hash,role) VALUES(?,?,?,'unused','ADMIN')",userId,memberId,userId+"@test.invalid");}
 JwtRequestPostProcessor as(String role){return jwt().jwt(j->j.subject(userId.toString()).claim("memberId",memberId.toString()).claim("role",role)).authorities(new SimpleGrantedAuthority("ROLE_"+role));}
 MockHttpServletRequestBuilder body(MockHttpServletRequestBuilder r,Object value,String role)throws Exception{return r.with(as(role)).contentType("application/json").content(json.writeValueAsString(value));}
 Map<String,Object> player(String name,String primary,String secondary,int rating){var p=new HashMap<String,Object>(Map.of("fullName",name,"primaryPosition",primary,"rating",rating,"attack",3,"defence",4,"passing",3,"fitness",5,"canPlayGoalkeeper",false,"preferredFoot","LEFT"));if(secondary!=null)p.put("secondaryPosition",secondary);return p;}
 String create(Map<String,Object> p)throws Exception{return json.readTree(mvc.perform(body(post("/api/operations/players"),p,"ORGANIZER")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("id").asText();}

 @Test void playerProfilesPersistAndAreValidated()throws Exception{
  String id=create(player(" Faris A ","DEFENDER","MIDFIELDER",7));
  var row=db.queryForMap("SELECT * FROM members WHERE id=?",UUID.fromString(id));
  assertEquals("Faris A",row.get("full_name"));assertEquals("DEFENDER",row.get("primary_position"));assertEquals("MIDFIELDER",row.get("secondary_position"));
  assertEquals(7,((Number)row.get("rating")).intValue());assertEquals(4,((Number)row.get("defence")).intValue());assertEquals("LEFT",row.get("preferred_foot"));assertEquals(true,row.get("active"));
  var edit=player("Faris A","GOALKEEPER",null,9);edit.put("canPlayGoalkeeper",true);edit.put("active",false);
  mvc.perform(body(put("/api/operations/players/"+id),edit,"ADMIN")).andExpect(status().isOk()).andExpect(jsonPath("$.secondary_position").doesNotExist()).andExpect(jsonPath("$.can_play_goalkeeper").value(true)).andExpect(jsonPath("$.active").value(false));
  mvc.perform(get("/api/operations/players").with(as("ORGANIZER"))).andExpect(status().isOk()).andExpect(jsonPath("$[?(@.id=='"+id+"')].rating").value(9));
  mvc.perform(body(post("/api/operations/players"),player("Same","MIDFIELDER","MIDFIELDER",5),"ADMIN")).andExpect(status().isBadRequest());
  mvc.perform(body(post("/api/operations/players"),player("Bad","STRIKER",null,5),"ADMIN")).andExpect(status().isBadRequest());
  mvc.perform(body(post("/api/operations/players"),player("Bad","FORWARD",null,11),"ADMIN")).andExpect(status().isBadRequest());
  mvc.perform(body(post("/api/operations/players"),player("Nope","FORWARD",null,5),"MEMBER")).andExpect(status().isForbidden());
  mvc.perform(body(put("/api/operations/players/"+id+"/rating"),Map.of("rating",4),"ORGANIZER")).andExpect(status().isOk());
  assertEquals(4,db.queryForObject("SELECT rating FROM members WHERE id=?",Integer.class,UUID.fromString(id)));
 }

 @Test void teamSheetsStoreAvailablePlayersAndLineupsWithoutAMatch()throws Exception{
  List<String> ids=new ArrayList<>();for(int i=0;i<4;i++)ids.add(create(player("Player "+i,i==0?"GOALKEEPER":"MIDFIELDER",null,5+i)));
  int matches=db.queryForObject("SELECT count(*) FROM matches",Integer.class);
  String sheet=json.readTree(mvc.perform(body(post("/api/operations/team-sheets"),Map.of("name","Friday kickabout","playedOn","2026-12-18","venue","Aspire","memberIds",ids),"ORGANIZER")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString()).get("id").asText();
  assertEquals(matches,db.queryForObject("SELECT count(*) FROM matches",Integer.class));
  mvc.perform(get("/api/operations/team-sheets/"+sheet).with(as("ORGANIZER"))).andExpect(status().isOk()).andExpect(jsonPath("$.players.length()").value(4)).andExpect(jsonPath("$.players[0].side").value("UNASSIGNED")).andExpect(jsonPath("$.players[0].primary_position").exists());
  List<Map<String,Object>> lineup=new ArrayList<>();
  for(int i=0;i<4;i++)lineup.add(Map.of("memberId",ids.get(i),"side",i%2==0?"HOME":"AWAY","position",i<2?"GOALKEEPER":"MIDFIELDER","starter",true,"x",50,"y",i<2?88:14,"shirtNumber",i+1));
  var input=new HashMap<String,Object>(Map.of("starterLimit",2,"homeName","Blacks","awayName","Whites","homeColor","#111111","awayColor","#EEEEEE","homeFormation","1","awayFormation","1","players",lineup));
  mvc.perform(body(put("/api/operations/team-sheets/"+sheet+"/lineup"),input,"ORGANIZER")).andExpect(status().isOk());
  assertEquals("HOME",db.queryForObject("SELECT side FROM team_sheet_players WHERE sheet_id=? AND member_id=?",String.class,UUID.fromString(sheet),UUID.fromString(ids.get(0))));
  assertEquals("Blacks",db.queryForObject("SELECT home_name FROM team_sheets WHERE id=?",String.class,UUID.fromString(sheet)));
  // Too many starters for a side, a wrong formation and a player outside the sheet are all rejected without partial writes.
  var crowded=new ArrayList<>(lineup);crowded.set(1,Map.of("memberId",ids.get(1),"side","HOME","position","MIDFIELDER","starter",true,"x",50,"y",14));crowded.set(3,Map.of("memberId",ids.get(3),"side","HOME","position","MIDFIELDER","starter",true,"x",50,"y",14));input.put("players",crowded);
  mvc.perform(body(put("/api/operations/team-sheets/"+sheet+"/lineup"),input,"ORGANIZER")).andExpect(status().isBadRequest());
  input.put("players",lineup);input.put("homeFormation","2");
  mvc.perform(body(put("/api/operations/team-sheets/"+sheet+"/lineup"),input,"ORGANIZER")).andExpect(status().isBadRequest());
  input.put("homeFormation","1");input.put("players",List.of(Map.of("memberId",memberId.toString(),"side","HOME","position","FORWARD","starter",false,"x",50,"y",50)));
  mvc.perform(body(put("/api/operations/team-sheets/"+sheet+"/lineup"),input,"ORGANIZER")).andExpect(status().isBadRequest());
  assertEquals("Blacks",db.queryForObject("SELECT home_name FROM team_sheets WHERE id=?",String.class,UUID.fromString(sheet)));
  // Changing availability keeps existing places and drops removed players.
  mvc.perform(body(put("/api/operations/team-sheets/"+sheet),Map.of("name","Friday kickabout","memberIds",List.of(ids.get(0),ids.get(2),memberId.toString())),"ORGANIZER")).andExpect(status().isOk());
  assertEquals(3,db.queryForObject("SELECT count(*) FROM team_sheet_players WHERE sheet_id=?",Integer.class,UUID.fromString(sheet)));
  assertEquals("HOME",db.queryForObject("SELECT side FROM team_sheet_players WHERE sheet_id=? AND member_id=?",String.class,UUID.fromString(sheet),UUID.fromString(ids.get(0))));
  mvc.perform(body(post("/api/operations/team-sheets"),Map.of("name","Dupes","memberIds",List.of(ids.get(0),ids.get(0))),"ORGANIZER")).andExpect(status().isBadRequest());
  mvc.perform(body(post("/api/operations/team-sheets"),Map.of("name","Ghost","memberIds",List.of(UUID.randomUUID().toString())),"ORGANIZER")).andExpect(status().isBadRequest());
  mvc.perform(get("/api/operations/team-sheets").with(as("MEMBER"))).andExpect(status().isForbidden());
  mvc.perform(delete("/api/operations/team-sheets/"+sheet).with(as("ORGANIZER"))).andExpect(status().isOk());
  assertEquals(0,db.queryForObject("SELECT count(*) FROM team_sheet_players WHERE sheet_id=?",Integer.class,UUID.fromString(sheet)));
  assertEquals(1,db.queryForObject("SELECT count(*) FROM members WHERE id=?",Integer.class,UUID.fromString(ids.get(0))));
 }
}
